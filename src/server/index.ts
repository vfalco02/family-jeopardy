import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import express from 'express'
import { WebSocketServer, type WebSocket } from 'ws'
import type { ClientMsg, ServerMsg } from '../shared/protocol.js'
import { Game, publicView } from './state.js'

// Node's built-in .env loader; the file is optional in dev.
try { process.loadEnvFile() } catch { /* no .env */ }

const PORT = Number(process.env.PORT ?? 3000)
const HOST_PIN = process.env.HOST_PIN ?? ''
const PROD = process.env.NODE_ENV === 'production'

const game = new Game()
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
      return send(ws, stateFor(msg.role))
    }

    const role = roles.get(ws)
    if (!role) return send(ws, { t: 'denied', reason: 'Say hello first' })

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

server.listen(PORT, () => {
  const web = PROD ? PORT : 5173
  const ip = lanAddress()
  console.log(`\n  Family Jeopardy — server on :${PORT}${PROD ? '' : '  (vite on :5173)'}`)
  console.log(`  TV     http://${ip}:${web}/board`)
  console.log(`  Host   http://${ip}:${web}/host${HOST_PIN ? '   (PIN required)' : '   (no PIN set)'}\n`)
})
