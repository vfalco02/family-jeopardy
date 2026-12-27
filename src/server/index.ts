import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import express from 'express'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientMsg, ServerMsg } from '../shared/protocol.js'
import type { GameState } from '../shared/types.js'
import { buildBoard, catalog, ensureUsageMigrated, recordUse, resetUsage } from './bank.js'
import { generateGame, GenerationError, markBoardUsed, unplayedBoards } from './generate.js'
import { Game, publicView } from './state.js'

// Node's built-in .env loader; the file is optional in dev.
try { process.loadEnvFile() } catch { /* no .env */ }

const PORT = Number(process.env.PORT ?? 3000)
const HOST_PIN = process.env.HOST_PIN ?? ''
const PROD = process.env.NODE_ENV === 'production'

// Fingerprints the built client assets so already-open TV/Host/Buzzer tabs
// automatically reload after a new Railway deploy instead of running stale UI.
const BUILD_ID = (() => {
  if (!PROD) return 'dev'
  try {
    const dist = resolve(import.meta.dirname, '../../dist/client')
    const h = createHash('sha256')
    for (const f of ['host.html', 'board.html', 'buzz.html']) {
      h.update(readFileSync(resolve(dist, f)))
    }
    return h.digest('hex').slice(0, 12)
  } catch {
    return Date.now().toString(36)
  }
})()

const game = new Game()

/**
 * The game survives a server restart. Without this, a crash or a code reload
 * mid-game throws away everyone's scores — which is exactly the moment you
 * least want to be re-typing them.
 */
const DATA_DIR = process.env.DATA_DIR
  ? resolve(process.env.DATA_DIR)
  : resolve(import.meta.dirname, '../../data')
const SESSION_FILE = resolve(DATA_DIR, 'session.json')
const SESSION_VERSION = 4

const loadSession = () => {
  try {
    const saved = JSON.parse(readFileSync(SESSION_FILE, 'utf8'))
    if (saved.version !== SESSION_VERSION) return
    const state = saved.state as GameState
    if (!Array.isArray(state.rounds) || !Array.isArray(state.players)) return
    game.restore(state)
    console.log(`  restored session: ${state.players.length} players, phase ${state.phase}`)
    return true
  } catch {
    // No session yet, or an unreadable one.
  }
  return false
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
const writeSessionNow = () => {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  try {
    mkdirSync(DATA_DIR, { recursive: true })
    const tmp = `${SESSION_FILE}.tmp`
    writeFileSync(tmp, JSON.stringify({ version: SESSION_VERSION, state: game.state }))
    renameSync(tmp, SESSION_FILE) // atomic, so a crash mid-write can't corrupt it
  } catch (err) {
    console.error('could not save session', err)
  }
}

const saveSession = () => {
  if (saveTimer) return
  saveTimer = setTimeout(writeSessionNow, 150)
}

const app = express()
const server = createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

type Role = 'board' | 'host' | 'player'
type Claim = { playerId: string; memberName: string }
const roles = new WeakMap<WebSocket, Role>()
const claims = new Map<WebSocket, Claim>()

const onlineIds = () => [...new Set([...claims.values()].map((c) => c.playerId))]

const onlineMembers = (): Record<string, string[]> => {
  const byId: Record<string, string[]> = {}
  for (const { playerId, memberName } of claims.values()) {
    ;(byId[playerId] ??= []).push(memberName)
  }
  return byId
}

const send = (ws: WebSocket, msg: ServerMsg) => {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
}

const stateFor = (role: Role, ws?: WebSocket): ServerMsg => {
  if (role === 'host') {
    return {
      t: 'state',
      role: 'host',
      state: game.state,
      canUndo: game.canUndo,
      onlineIds: onlineIds(),
      onlineMembers: onlineMembers(),
      serverNow: Date.now(),
      buildId: BUILD_ID,
    }
  }
  const claimedId = role === 'player' && ws ? claims.get(ws)?.playerId ?? null : null
  return {
    t: 'state',
    role,
    state: publicView(game.state, claimedId),
    canUndo: game.canUndo,
    onlineIds: onlineIds(),
    onlineMembers: onlineMembers(),
    serverNow: Date.now(),
    buildId: BUILD_ID,
  }
}

let buzzExpiryTimer: ReturnType<typeof setTimeout> | null = null
const syncBuzzExpiryTimer = () => {
  if (buzzExpiryTimer) {
    clearTimeout(buzzExpiryTimer)
    buzzExpiryTimer = null
  }
  const s = game.state
  if (!s.active || !s.buzzer?.open || s.buzzer.winnerId || !s.timerEndsAt) return
  const delay = Math.max(0, s.timerEndsAt - Date.now())
  buzzExpiryTimer = setTimeout(() => {
    buzzExpiryTimer = null
    if (game.expireBuzzWindow()) broadcast()
  }, delay + 25)
  buzzExpiryTimer.unref()
}

const broadcast = (persist = true) => {
  syncBuzzExpiryTimer()
  for (const ws of wss.clients) {
    const role = roles.get(ws)
    if (role) send(ws, stateFor(role, ws))
  }
  if (persist) saveSession()
}

const refreshSavedCount = () => {
  game.state.savedBoards = unplayedBoards().length
}

const broadcastCatalog = () => {
  const msg: ServerMsg = { t: 'catalog', ...catalog() }
  for (const ws of wss.clients) {
    if (roles.get(ws) === 'host') send(ws, msg)
  }
}

/**
 * Generation takes a minute or two, so the state carries a progress string and
 * both screens react to it. Only one run at a time.
 */
const runGeneration = async (topics: string) => {
  if (game.state.generating) return
  game.state.genError = null
  game.state.generating = 'Asking Claude for a board…'
  broadcast()

  try {
    const board = await generateGame(topics, (step) => {
      game.state.generating = step
      broadcast()
    })
    markBoardUsed(board.id)
    game.installBoard(board, false)
    game.state.final = null
    broadcastCatalog()
    console.log(`generated board ${board.id}`)
  } catch (err) {
    game.state.genError =
      err instanceof GenerationError ? err.message : `Generation failed: ${String(err)}`
    console.error(err)
  } finally {
    game.state.generating = null
    refreshSavedCount()
    broadcast()
  }
}

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    let msg: ClientMsg
    try {
      msg = JSON.parse(String(raw))
    } catch {
      return send(ws, { t: 'error', message: 'bad json' })
    }

    if (msg.t === 'hello') {
      if (msg.role === 'host' && HOST_PIN && msg.pin !== HOST_PIN) {
        return send(ws, { t: 'denied', reason: 'Wrong PIN' })
      }
      roles.set(ws, msg.role)
      send(ws, stateFor(msg.role, ws))
      // The host's category picker needs the bank up front.
      if (msg.role === 'host') send(ws, { t: 'catalog', ...catalog() })
      return
    }

    const role = roles.get(ws)
    if (!role) return send(ws, { t: 'denied', reason: 'Say hello first' })

    if (msg.t === 'catalog:get') {
      if (role !== 'host') return
      return send(ws, { t: 'catalog', ...catalog() })
    }

    if (msg.t === 'game:build') {
      if (role !== 'host') return
      const board = buildBoard(msg.round1, msg.round2, msg.finalAnswer, false)
      if (!board) {
        game.state.genError = 'That board could not be built — pick 6 categories per round.'
      } else {
        game.installBoard(board, false)
      }
      broadcast()
      return send(ws, { t: 'catalog', ...catalog() })
    }

    if (msg.t === 'game:start') {
      if (role !== 'host') return
      const started = game.apply(msg, role)
      if (started) {
        if (game.state.boardId !== 'test-board' && game.state.bankFinal) {
          recordUse(game.state.rounds.flat(), game.state.bankFinal.answer)
          broadcastCatalog()
        }
        broadcast()
      } else {
        send(ws, stateFor(role, ws))
      }
      return
    }

    if (msg.t === 'bank:reset') {
      if (role !== 'host') return
      resetUsage()
      return send(ws, { t: 'catalog', ...catalog() })
    }

    if (msg.t === 'game:generate') {
      if (role !== 'host') return
      void runGeneration(msg.topics)
      return
    }

    if (msg.t === 'game:useSaved') {
      if (role !== 'host') return
      const board = unplayedBoards()[0]
      if (!board) {
        game.state.genError = 'No saved boards. Run `npm run generate` first.'
      } else {
        markBoardUsed(board.id)
        game.installBoard(board, false)
        broadcastCatalog()
      }
      refreshSavedCount()
      return broadcast()
    }

    if (msg.t === 'player:join') {
      if (role !== 'player' && role !== 'host') return
      const res = game.joinPlayer(msg.name)
      if (!res) return send(ws, { t: 'error', message: 'Could not join game (empty name or game is full).' })
      if (role === 'player') {
        const memberName = msg.memberName?.trim().slice(0, 20) ?? ''
        claims.set(ws, { playerId: res.id, memberName })
      }
      send(ws, { t: 'joined', playerId: res.id })
      broadcast(res.added)
      return
    }

    if (msg.t === 'player:claim') {
      if (role !== 'player') return
      const prev = claims.get(ws)
      if (msg.playerId && game.state.players.some((p) => p.id === msg.playerId)) {
        const memberName = msg.memberName?.trim().slice(0, 20) ?? ''
        if (prev?.playerId === msg.playerId && prev.memberName === memberName) return
        claims.set(ws, { playerId: msg.playerId, memberName })
      } else {
        if (!prev) return
        claims.delete(ws)
      }
      broadcast(false)
      return
    }

    const changed = msg.t === 'undo' ? role === 'host' && game.undo() : game.apply(msg, role)
    if (changed) {
      if (msg.t === 'player:remove') {
        for (const [sock, claim] of claims) {
          if (claim.playerId === msg.id) claims.delete(sock)
        }
      }
      broadcast()
    } else send(ws, stateFor(role, ws)) // keep a rejected client in sync
  })

  ws.on('close', () => {
    if (claims.delete(ws)) broadcast(false)
  })
})

// Keep WebSockets alive through cloud reverse proxies (e.g. Railway) that drop idle sockets.
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState === ws.OPEN) ws.ping()
  }
}, 25_000).unref()

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    pinRequired: HOST_PIN !== '',
    players: game.state.players.length,
    lanIp: lanAddress(),
  })
})

if (PROD) {
  const dist = resolve(import.meta.dirname, '../../dist/client')
  app.use(express.static(dist, { index: false }))
  const sendHtml = (file: string) => (_req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store')
    res.sendFile(resolve(dist, file))
  }
  app.get('/board', sendHtml('board.html'))
  app.get('/host', sendHtml('host.html'))
  app.get('/buzz', sendHtml('buzz.html'))
  app.get('/', sendHtml('index.html'))
}

const lanAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address ?? 'localhost'

// No board until the host picks one — a boot-time deal would mark twelve
// categories played that nobody ever saw.
loadSession()
ensureUsageMigrated()
refreshSavedCount()
syncBuzzExpiryTimer()

server.listen(PORT, () => {
  const web = PROD ? PORT : 5173
  const ip = lanAddress()
  console.log(`\n  Family Jeopardy — server on :${PORT}${PROD ? '' : '  (vite on :5173)'}`)
  console.log(`  TV     http://${ip}:${web}/board`)
  console.log(`  Host   http://${ip}:${web}/host${HOST_PIN ? '   (PIN required)' : '   (no PIN set)'}`)
  console.log(`  Buzzer http://${ip}:${web}/buzz\n`)
})

// Graceful shutdown on SIGTERM/SIGINT (e.g. Railway redeploying a volume-backed
// container) so we flush session state and exit 0 instead of triggering false
// "deployment crashed" alerts.
let shuttingDown = false
const shutdown = () => {
  if (shuttingDown) return
  shuttingDown = true
  writeSessionNow()
  for (const ws of wss.clients) ws.close(1001, 'Server restarting')
  wss.close()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2500).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
