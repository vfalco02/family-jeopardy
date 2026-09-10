import { nanoid } from 'nanoid'
import type { ClientMsg } from '../shared/protocol.js'
import type { Category } from '../shared/types.js'
import {
  activeBoard,
  isRoundComplete,
  wagerCap,
  type FinalStage,
  type GameState,
  type PublicState,
} from '../shared/types.js'
import { assembleBoard } from './bank.js'
import { sampleFinal, sampleRounds } from './sampleBoard.js'

const UNDO_DEPTH = 20

/**
 * Boards come from the local clue bank — instant, offline and free. The
 * hard-coded sample is only a fallback for an empty or unreadable data/clues.
 */
export const newGame = (): GameState => {
  const dealt = assembleBoard()
  return {
    ...blankGame(),
    phase: 'board',
    rounds: dealt?.rounds ?? sampleRounds(),
    boardId: dealt?.id ?? null,
    bankFinal: dealt?.final ?? null,
  }
}

/**
 * No board at all. Booting into this rather than a dealt board keeps "played"
 * meaning exactly one thing: the host started a game with this category.
 */
const blankGame = (): GameState => ({
  phase: 'lobby',
  players: [],
  rounds: [[], []],
  round: 0,
  cursor: { cat: 0, clue: 0 },
  active: null,
  boardId: null,
  final: null,
  generating: null,
  genError: null,
  savedBoards: 0,
  bankFinal: null,
})

const FINAL_STAGES: FinalStage[] = ['category', 'wagers', 'clue', 'adjudicate', 'results']

/** Board clients get everything except the answers. */
export const publicView = (s: GameState): PublicState => {
  const { bankFinal: _withheld, ...rest } = s
  return {
  ...rest,
  rounds: s.rounds.map((board) =>
    board.map((c) => ({
      title: c.title,
      clues: c.clues.map(({ value, prompt, played }) => ({ value, prompt, played })),
    })),
  ),
  final: s.final && {
    stage: s.final.stage,
    category: s.final.category,
    // The clue appears when it is revealed; the answer and the wagers only at
    // the very end, so nobody on the couch can read them off the TV early.
    prompt: revealedFrom(s.final.stage, 'clue') ? s.final.prompt : null,
    answer: s.final.stage === 'results' ? s.final.answer : null,
    wagers: s.final.stage === 'results' ? s.final.wagers : {},
    marks: s.final.stage === 'results' ? s.final.marks : {},
  },
  }
}

const revealedFrom = (stage: FinalStage, from: FinalStage) =>
  FINAL_STAGES.indexOf(stage) >= FINAL_STAGES.indexOf(from)

const clueAt = (s: GameState, at: { cat: number; clue: number }) =>
  activeBoard(s)[at.cat]?.clues[at.clue]

export class Game {
  // A real deal happens at boot only when there is no session to restore.
  state: GameState = blankGame()
  private history: GameState[] = []

  get canUndo() {
    return this.history.length > 0
  }

  private snapshot() {
    this.history.push(structuredClone(this.state))
    if (this.history.length > UNDO_DEPTH) this.history.shift()
  }

  /** Swap in a generated board, keeping the roster but resetting the game. */
  installBoard(board: {
    id: string
    rounds: Category[][]
    final?: { category: string; prompt: string; answer: string; acceptable: string[] }
  }) {
    const players = this.state.players.map((p) => ({ ...p, score: 0 }))
    // blankGame, not newGame: newGame deals from the bank and marks those
    // categories played, which would burn a random 12 every time the host
    // installs a board they chose themselves.
    this.state = {
      ...blankGame(),
      phase: 'board',
      players,
      rounds: board.rounds,
      boardId: board.id,
      bankFinal: board.final ?? null,
    }
    this.history = []
  }

  /** Adopt a state loaded from disk. Undo history does not survive a restart. */
  restore(state: GameState) {
    this.state = state
    this.history = []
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
        const board = activeBoard(s)
        if (s.active || s.final || board.length === 0) return false
        const cols = board.length
        const rows = board[0]!.clues.length
        const cat = clamp(s.cursor.cat + msg.dx, 0, cols - 1)
        const clue = clamp(s.cursor.clue + msg.dy, 0, rows - 1)
        if (cat === s.cursor.cat && clue === s.cursor.clue) return false
        s.cursor = { cat, clue }
        return true
      }

      case 'cursor:set': {
        if (s.active || s.final) return false
        if (!clueAt(s, { cat: msg.cat, clue: msg.clue })) return false
        s.cursor = { cat: msg.cat, clue: msg.clue }
        return true
      }

      case 'cursor:select': {
        if (s.active || s.final) return false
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

      case 'round:next': {
        if (from !== 'host' || s.final || s.round >= s.rounds.length - 1) return false
        this.snapshot()
        s.round += 1
        s.cursor = { cat: 0, clue: 0 }
        s.active = null
        s.phase = 'board'
        return true
      }

      case 'final:start': {
        if (from !== 'host' || s.final || s.players.length === 0) return false
        this.snapshot()
        s.final = { ...(s.bankFinal ?? sampleFinal()), stage: 'category', wagers: {}, marks: {} }
        for (const p of s.players) s.final.wagers[p.id] = 0
        s.active = null
        s.phase = 'final'
        return true
      }

      case 'final:wager': {
        if (from !== 'host' || !s.final || s.final.stage !== 'wagers') return false
        const player = s.players.find((p) => p.id === msg.playerId)
        if (!player || !Number.isFinite(msg.amount)) return false
        const amount = clamp(Math.round(msg.amount), 0, wagerCap(player.score))
        if (s.final.wagers[player.id] === amount) return false
        this.snapshot()
        s.final.wagers[player.id] = amount
        return true
      }

      case 'final:mark': {
        if (from !== 'host' || !s.final || s.final.stage !== 'adjudicate') return false
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        this.snapshot()
        s.final.marks[msg.playerId] = msg.correct
        return true
      }

      case 'final:advance': {
        if (from !== 'host' || !s.final) return false
        const next = FINAL_STAGES[FINAL_STAGES.indexOf(s.final.stage) + 1]
        if (!next) return false
        this.snapshot()
        // Scores move exactly once, on the way into results, so the host can
        // freely change their mind while adjudicating.
        if (next === 'results') {
          for (const p of s.players) {
            const mark = s.final.marks[p.id]
            if (mark === undefined) continue
            p.score += mark ? (s.final.wagers[p.id] ?? 0) : -(s.final.wagers[p.id] ?? 0)
          }
          s.phase = 'done'
        }
        s.final.stage = next
        return true
      }

      case 'game:new': {
        if (from !== 'host') return false
        this.snapshot()
        const players = s.players.map((p) => ({ ...p, score: 0 }))
        this.state = { ...newGame(), players }
        return true
      }

      case 'bank:reset':
      case 'catalog:get':
      case 'game:build':
      case 'game:generate':
      case 'game:useSaved':
        return false // handled in the server, not the state machine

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
    // A finished board pauses at roundEnd so the host can announce Double
    // Jeopardy; only the last round drops straight through to done.
    s.phase = !isRoundComplete(activeBoard(s))
      ? 'board'
      : s.round < s.rounds.length - 1
        ? 'roundEnd'
        : 'done'
    this.parkCursor()
  }

  /**
   * Leave the highlight on a square that can still be picked — otherwise the
   * next press of the remote lands on a dead cell and looks like a hang.
   */
  private parkCursor() {
    const s = this.state
    const board = activeBoard(s)
    const cols = board.length
    const rows = board[0]?.clues.length ?? 0
    const total = cols * rows
    if (total === 0) return
    const start = s.cursor.clue * cols + s.cursor.cat
    for (let k = 0; k < total; k++) {
      const i = (start + k) % total
      const at = { cat: i % cols, clue: Math.floor(i / cols) }
      if (!board[at.cat]!.clues[at.clue]!.played) {
        s.cursor = at
        return
      }
    }
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
