import { nanoid } from 'nanoid'
import type { ClientMsg } from '../shared/protocol.js'
import {
  CLUE_PARTICIPATION_COINS,
  CORRECT_BONUS_COINS,
  isTrapKind,
  JUNIOR_PARTICIPATION_COINS,
  startingCoins,
} from '../shared/shop.js'
import {
  activeBoard,
  isRoundComplete,
  startingPowers,
  type GameMode,
  type GameState,
} from '../shared/types.js'
import { handleClassic } from './handlers/classic.js'
import {
  blankGame,
  clueAt,
  placeDailyDoubles,
  placeHiddenSpaces,
  reopenBuzzers,
  resetSession,
  sanitizePowers,
  sanitizeSettings,
  startingScore,
  type BoardInstallInput,
  type ClientRole,
  type HandlerCtx,
} from './handlers/context.js'
import { handleFinal } from './handlers/final.js'
import { handleLobby } from './handlers/lobby.js'
import { handlePowers } from './handlers/powers.js'
import { handleShop } from './handlers/shop.js'
import { handleWager } from './handlers/wager.js'

export { newGame } from './handlers/context.js'
export { publicView } from './handlers/publicView.js'

const UNDO_DEPTH = 20

const HANDLERS = [handleClassic, handleWager, handlePowers, handleShop, handleFinal, handleLobby] as const

export class Game {
  // A real deal happens at boot only when there is no session to restore.
  state: GameState = blankGame()
  private history: GameState[] = []
  private readonly ctx: HandlerCtx

  constructor() {
    const self = this
    this.ctx = {
      get state() {
        return self.state
      },
      snapshot: () => self.snapshot(),
      setTimer: (durationMs, now) => self.setTimer(durationMs, now),
      clearTimer: () => self.clearTimer(),
      closeActive: (correctPlayerIds) => self.closeActive(correctPlayerIds),
      reopenBuzzers: (opts) => reopenBuzzers(self.ctx, opts),
      installBoard: (board, startNow) => self.installBoard(board, startNow),
      resetSession: (overrides) => {
        self.state = resetSession(self.state, overrides)
      },
    }
  }

  get canUndo() {
    return this.history.length > 0
  }

  private snapshot() {
    this.history.push(structuredClone(this.state))
    if (this.history.length > UNDO_DEPTH) this.history.shift()
  }

  /** Stage (or start) a built/generated board, keeping the roster and settings. */
  installBoard(board: BoardInstallInput, startNow = false) {
    const { settings, gameMode } = this.state
    // resetSession uses blankGame (not newGame): newGame deals from the bank
    // and marks those categories played, which would burn a random 12 every
    // time the host installs a board they chose themselves.
    let rounds =
      settings.dailyDoubles && gameMode === 'classic'
        ? placeDailyDoubles(board.rounds)
        : board.rounds
    if (settings.boardSpaces) rounds = placeHiddenSpaces(rounds)
    this.state = resetSession(this.state, {
      phase: startNow ? 'board' : 'lobby',
      rounds,
      boardId: board.id,
      bankFinal: board.final ?? null,
    })
    this.history = []
  }

  /** Adopt a state loaded from disk. Undo history does not survive a restart. */
  restore(state: GameState) {
    const settings = sanitizeSettings(state.settings)
    const gameMode: GameMode = state.gameMode === 'wager' ? 'wager' : 'classic'
    const difficulty =
      state.difficulty === 'family' ||
      state.difficulty === 'adult' ||
      state.difficulty === 'extreme'
        ? state.difficulty
        : 'all'
    this.state = {
      ...state,
      players: (state.players ?? []).map((p) => ({
        ...p,
        coins:
          typeof p.coins === 'number' && Number.isFinite(p.coins)
            ? Math.max(0, Math.round(p.coins))
            : startingCoins(!!p.junior),
        junior: !!p.junior,
        powerUps: sanitizePowers(p.powerUps, !!p.junior),
      })),
      answerRevealed: state.answerRevealed ?? false,
      buzzer: state.buzzer ?? null,
      dailyDouble: state.dailyDouble ?? null,
      autoOpenBuzzers: state.autoOpenBuzzers ?? false,
      pickerId: state.pickerId ?? null,
      timerEndsAt: state.timerEndsAt ?? null,
      timerDurationMs: state.timerDurationMs ?? null,
      showQr: state.showQr ?? false,
      tvSoundOn: state.tvSoundOn ?? true,
      teamMode: state.teamMode ?? false,
      gameMode,
      difficulty,
      wagerClue: state.wagerClue ?? null,
      cluePowers: state.cluePowers ?? null,
      lastSkippedIds: state.lastSkippedIds ?? [],
      traps: (state.traps ?? []).map((t) => ({
        ...t,
        kind: isTrapKind(t.kind) ? t.kind : 'trapSteal',
      })),
      boardBanner: state.boardBanner ?? null,
      lastMysteryDraw: state.lastMysteryDraw ?? {},
      pickHijacked: state.pickHijacked ?? false,
      settings,
      final: state.final
        ? {
            ...state.final,
            wagerReady: state.final.wagerReady ?? [],
            wagerBy: state.final.wagerBy ?? {},
            responses: state.final.responses ?? {},
            responseBy: state.final.responseBy ?? {},
            answerRevealed: state.final.answerRevealed ?? false,
            revealedIds: state.final.revealedIds ?? [],
            spotlightId: state.final.spotlightId ?? null,
          }
        : null,
    }
    this.history = []
  }

  /** Join as an existing player (case-insensitive match) or add a new one. */
  joinPlayer(rawName: string): { id: string; added: boolean } | null {
    const name = rawName.trim().slice(0, 20)
    if (!name) return null
    const existing = this.state.players.find((p) => p.name.toLowerCase() === name.toLowerCase())
    if (existing) return { id: existing.id, added: false }
    if (this.state.players.length >= 8) return null
    this.snapshot()
    const id = nanoid(8)
    this.state.players.push({
      id,
      name,
      score: startingScore(this.state.gameMode, this.state.settings),
      coins: startingCoins(false),
      junior: false,
      powerUps: startingPowers(false),
    })
    return { id, added: true }
  }

  undo(): boolean {
    const prev = this.history.pop()
    if (!prev) return false
    this.state = prev
    return true
  }

  /**
   * Applies a host/board/player intent. Returns true if the state changed and
   * should be broadcast. Every branch that mutates snapshots first, except
   * cursor movement and live buzzer presses — undoing a highlight move or a
   * buzz press is noise, not a scoring correction.
   */
  apply(msg: ClientMsg, from: ClientRole): boolean {
    for (const handle of HANDLERS) {
      const result = handle(this.ctx, msg, from)
      if (result !== undefined) return result
    }
    return false
  }

  private setTimer(durationMs: number, now = Date.now()) {
    if (!this.state.settings.timersEnabled) {
      this.clearTimer()
      return
    }
    this.state.timerEndsAt = now + durationMs
    this.state.timerDurationMs = durationMs
  }

  private clearTimer() {
    this.state.timerEndsAt = null
    this.state.timerDurationMs = null
  }

  /** Lock buzzers if an open buzz-in/steal countdown has elapsed. */
  expireBuzzWindow(now = Date.now()): boolean {
    const s = this.state
    if (!s.active || !s.buzzer?.open || s.buzzer.winnerId || !s.timerEndsAt) return false
    if (now < s.timerEndsAt) return false
    s.buzzer.open = false
    return true
  }

  private closeActive(correctPlayerIds: string[] = []) {
    const s = this.state
    if (!s.active) return
    const clue = clueAt(s, s.active)
    if (clue) clue.played = true
    const winners = new Set(correctPlayerIds)
    for (const p of s.players) {
      const base = p.junior ? JUNIOR_PARTICIPATION_COINS : CLUE_PARTICIPATION_COINS
      const bonus = winners.has(p.id) ? CORRECT_BONUS_COINS : 0
      p.coins = (p.coins ?? startingCoins(p.junior)) + base + bonus
    }
    s.lastSkippedIds = [...(s.cluePowers?.skipped ?? [])]
    s.active = null
    s.answerRevealed = false
    s.buzzer = null
    s.dailyDouble = null
    s.wagerClue = null
    s.cluePowers = null
    s.pickHijacked = false
    this.clearTimer()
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
