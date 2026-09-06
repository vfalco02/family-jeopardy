import { nanoid } from 'nanoid'
import type { ClientMsg } from '../shared/protocol.js'
import { isBoardComplete, type GameState, type PublicState } from '../shared/types.js'
import { sampleBoard } from './sampleBoard.js'

const UNDO_DEPTH = 20

export const newGame = (): GameState => ({
  phase: 'board',
  players: [],
  categories: sampleBoard(),
  cursor: { cat: 0, clue: 0 },
  active: null,
  boardId: null,
})

/** Board clients get everything except the answers. */
export const publicView = (s: GameState): PublicState => ({
  ...s,
  categories: s.categories.map((c) => ({
    title: c.title,
    clues: c.clues.map(({ value, prompt, played }) => ({ value, prompt, played })),
  })),
})

const clueAt = (s: GameState, at: { cat: number; clue: number }) =>
  s.categories[at.cat]?.clues[at.clue]

export class Game {
  state: GameState = newGame()
  private history: GameState[] = []

  get canUndo() {
    return this.history.length > 0
  }

  private snapshot() {
    this.history.push(structuredClone(this.state))
    if (this.history.length > UNDO_DEPTH) this.history.shift()
  }

  undo(): boolean {
    const prev = this.history.pop()
    if (!prev) return false
    this.state = prev
    return true
  }

  /**
   * Applies a host/board intent. Returns true if the state changed and should
   * be broadcast. Every branch that mutates snapshots first, except cursor
   * movement — undoing a highlight move is noise, not a correction.
   */
  apply(msg: ClientMsg, from: 'board' | 'host'): boolean {
    const s = this.state

    switch (msg.t) {
      case 'cursor:move': {
        if (s.active || s.categories.length === 0) return false
        const cols = s.categories.length
        const rows = s.categories[0]!.clues.length
        const cat = clamp(s.cursor.cat + msg.dx, 0, cols - 1)
        const clue = clamp(s.cursor.clue + msg.dy, 0, rows - 1)
        if (cat === s.cursor.cat && clue === s.cursor.clue) return false
        s.cursor = { cat, clue }
        return true
      }

      case 'cursor:set': {
        if (s.active) return false
        if (!clueAt(s, { cat: msg.cat, clue: msg.clue })) return false
        s.cursor = { cat: msg.cat, clue: msg.clue }
        return true
      }

      case 'cursor:select': {
        if (s.active) return false
        const clue = clueAt(s, s.cursor)
        if (!clue || clue.played) return false
        this.snapshot()
        s.active = { ...s.cursor }
        s.phase = 'clue'
        return true
      }

      case 'clue:close': {
        if (!s.active) return false
        this.snapshot()
        s.active = null
        s.phase = 'board'
        return true
      }

      case 'award': {
        if (from !== 'host' || !s.active) return false
        const player = s.players.find((p) => p.id === msg.playerId)
        const clue = clueAt(s, s.active)
        if (!player || !clue) return false
        this.snapshot()
        player.score += msg.correct ? clue.value : -clue.value
        // A wrong answer leaves the clue open so someone else can steal it.
        if (msg.correct) this.closeActive()
        return true
      }

      case 'pass': {
        if (from !== 'host' || !s.active) return false
        this.snapshot()
        this.closeActive()
        return true
      }

      case 'player:add': {
        if (from !== 'host') return false
        const name = msg.name.trim().slice(0, 20)
        if (!name || s.players.length >= 8) return false
        this.snapshot()
        s.players.push({ id: nanoid(8), name, score: 0 })
        return true
      }

      case 'player:remove': {
        if (from !== 'host') return false
        const i = s.players.findIndex((p) => p.id === msg.id)
        if (i < 0) return false
        this.snapshot()
        s.players.splice(i, 1)
        return true
      }

      case 'score:adjust': {
        if (from !== 'host') return false
        const player = s.players.find((p) => p.id === msg.id)
        if (!player) return false
        this.snapshot()
        player.score += msg.delta
        return true
      }

      case 'game:new': {
        if (from !== 'host') return false
        this.snapshot()
        const players = s.players.map((p) => ({ ...p, score: 0 }))
        this.state = { ...newGame(), players }
        return true
      }

      default:
        return false
    }
  }

  private closeActive() {
    const s = this.state
    if (!s.active) return
    const clue = clueAt(s, s.active)
    if (clue) clue.played = true
    s.active = null
    s.phase = isBoardComplete(s) ? 'done' : 'board'
    this.parkCursor()
  }

  /**
   * Leave the highlight on a square that can still be picked — otherwise the
   * next press of the remote lands on a dead cell and looks like a hang.
   */
  private parkCursor() {
    const s = this.state
    const cols = s.categories.length
    const rows = s.categories[0]?.clues.length ?? 0
    const total = cols * rows
    if (total === 0) return
    const start = s.cursor.clue * cols + s.cursor.cat
    for (let k = 0; k < total; k++) {
      const i = (start + k) % total
      const at = { cat: i % cols, clue: Math.floor(i / cols) }
      if (!s.categories[at.cat]!.clues[at.clue]!.played) {
        s.cursor = at
        return
      }
    }
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
