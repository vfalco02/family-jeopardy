import { createServer } from 'node:http'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import express from 'express'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientMsg, ServerMsg } from '../shared/protocol.js'
import type { GameState } from '../shared/types.js'
import { buildBoard, catalog, resetUsage } from './bank.js'
import { generateGame, GenerationError, markBoardUsed, unplayedBoards } from './generate.js'
import { Game, publicView } from './state.js'

// Node's built-in .env loader; the file is optional in dev.
try { process.loadEnvFile() } catch { /* no .env */ }

const PORT = Number(process.env.PORT ?? 3000)
const HOST_PIN = process.env.HOST_PIN ?? ''
const PROD = process.env.NODE_ENV === 'production'

const game = new Game()

/**
 * The game survives a server restart. Without this, a crash or a code reload
 * mid-game throws away everyone's scores — which is exactly the moment you
 * least want to be re-typing them.
 */
const SESSION_FILE = resolve(import.meta.dirname, '../../data/session.json')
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
const saveSession = () => {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    try {
      const tmp = `${SESSION_FILE}.tmp`
      writeFileSync(tmp, JSON.stringify({ version: SESSION_VERSION, state: game.state }))
      renameSync(tmp, SESSION_FILE) // atomic, so a crash mid-write can't corrupt it
    } catch (err) {
      console.error('could not save session', err)
    }
  }, 150)
}

const app = express()
const server = createServer(app)
const wss = new WebSocketServer({ server, path: '/ws' })

type Role = 'board' | 'host'
const roles = new WeakMap<WebSocket, Role>()

const send = (ws: WebSocket, msg: ServerMsg) => {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
}

const stateFor = (role: Role): ServerMsg =>
  role === 'host'
    ? { t: 'state', role: 'host', state: game.state, canUndo: game.canUndo }
    : { t: 'state', role: 'board', state: publicView(game.state), canUndo: game.canUndo }

const broadcast = () => {
  for (const ws of wss.clients) {
    const role = roles.get(ws)
    if (role) send(ws, stateFor(role))
  }
  saveSession()
}

const refreshSavedCount = () => {
  game.state.savedBoards = unplayedBoards().length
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
    game.installBoard(board)
    game.state.final = null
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
      send(ws, stateFor(msg.role))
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
      const board = buildBoard(msg.round1, msg.round2, msg.finalAnswer)
      if (!board) {
        game.state.genError = 'That board could not be built — pick 6 categories per round.'
      } else {
        game.installBoard(board)
      }
      broadcast()
      return send(ws, { t: 'catalog', ...catalog() })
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
        game.installBoard(board)
      }
      refreshSavedCount()
      return broadcast()
    }

    const changed = msg.t === 'undo' ? role === 'host' && game.undo() : game.apply(msg, role)
    if (changed) broadcast()
    else send(ws, stateFor(role)) // keep a rejected client in sync
  })
})

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, pinRequired: HOST_PIN !== '', players: game.state.players.length })
})

if (PROD) {
  const dist = resolve(import.meta.dirname, '../../dist/client')
  app.use(express.static(dist))
  app.get('/board', (_req, res) => res.sendFile(resolve(dist, 'board.html')))
  app.get('/host', (_req, res) => res.sendFile(resolve(dist, 'host.html')))
  app.get('/', (_req, res) => res.sendFile(resolve(dist, 'index.html')))
}

const lanAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address ?? 'localhost'

// No board until the host picks one — a boot-time deal would mark twelve
// categories played that nobody ever saw.
loadSession()
refreshSavedCount()

server.listen(PORT, () => {
  const web = PROD ? PORT : 5173
  const ip = lanAddress()
  console.log(`\n  Family Jeopardy — server on :${PORT}${PROD ? '' : '  (vite on :5173)'}`)
  console.log(`  TV     http://${ip}:${web}/board`)
  console.log(`  Host   http://${ip}:${web}/host${HOST_PIN ? '   (PIN required)' : '   (no PIN set)'}\n`)
})
