import { nanoid } from 'nanoid'
import type { ClientMsg } from '../shared/protocol.js'
import type { Category } from '../shared/types.js'
import {
  activeBoard,
  dailyDoubleCap,
  DEFAULT_SETTINGS,
  isRoundComplete,
  JUNIOR_POWERS,
  makeHintPattern,
  ROUND_VALUES,
  STANDARD_POWERS,
  startingPowers,
  wagerCap,
  wagerClueCap,
  wagerClueMin,
  type CluePowers,
  type FinalStage,
  type GameMode,
  type GameSettings,
  type GameState,
  type PowerInventory,
  type PowerUpKind,
  type PublicState,
  type WagerClueStage,
} from '../shared/types.js'
import { assembleBoard } from './bank.js'
import { sampleFinal, sampleRounds } from './sampleBoard.js'

const UNDO_DEPTH = 20

const sanitizeSettings = (input?: Partial<GameSettings>): GameSettings => ({
  timersEnabled: typeof input?.timersEnabled === 'boolean' ? input.timersEnabled : DEFAULT_SETTINGS.timersEnabled,
  buzzOpenSec: Number.isFinite(input?.buzzOpenSec)
    ? clamp(Math.round(input!.buzzOpenSec!), 5, 120)
    : DEFAULT_SETTINGS.buzzOpenSec,
  buzzStealSec: Number.isFinite(input?.buzzStealSec)
    ? clamp(Math.round(input!.buzzStealSec!), 3, 60)
    : DEFAULT_SETTINGS.buzzStealSec,
  buzzAnswerSec: Number.isFinite(input?.buzzAnswerSec)
    ? clamp(Math.round(input!.buzzAnswerSec!), 3, 30)
    : DEFAULT_SETTINGS.buzzAnswerSec,
  finalSec: Number.isFinite(input?.finalSec)
    ? clamp(Math.round(input!.finalSec!), 10, 120)
    : DEFAULT_SETTINGS.finalSec,
  earlyBuzzFreeze:
    typeof input?.earlyBuzzFreeze === 'boolean' ? input.earlyBuzzFreeze : DEFAULT_SETTINGS.earlyBuzzFreeze,
  freezeMs: Number.isFinite(input?.freezeMs)
    ? clamp(Math.round(input!.freezeMs!), 250, 5000)
    : DEFAULT_SETTINGS.freezeMs,
  dailyDoubles: typeof input?.dailyDoubles === 'boolean' ? input.dailyDoubles : DEFAULT_SETTINGS.dailyDoubles,
  startingBankroll: Number.isFinite(input?.startingBankroll)
    ? clamp(Math.round(input!.startingBankroll!), 500, 10000)
    : DEFAULT_SETTINGS.startingBankroll,
  wagerAnswerSec: Number.isFinite(input?.wagerAnswerSec)
    ? clamp(Math.round(input!.wagerAnswerSec!), 5, 90)
    : DEFAULT_SETTINGS.wagerAnswerSec,
  juniorHalfPenalty:
    typeof input?.juniorHalfPenalty === 'boolean' ? input.juniorHalfPenalty : DEFAULT_SETTINGS.juniorHalfPenalty,
  classicPowerUps:
    typeof input?.classicPowerUps === 'boolean' ? input.classicPowerUps : DEFAULT_SETTINGS.classicPowerUps,
})

const blankCluePowers = (): CluePowers => ({
  hinted: [],
  shielded: [],
  doubled: [],
  skipped: [],
  halved: [],
  lastEvent: null,
})

const sanitizePowers = (input?: Partial<PowerInventory>, junior?: boolean): PowerInventory => {
  const base = startingPowers(junior)
  if (!input) return base
  return {
    hint: Number.isFinite(input.hint) ? clamp(Math.round(input.hint!), 0, 9) : base.hint,
    shield: Number.isFinite(input.shield) ? clamp(Math.round(input.shield!), 0, 9) : base.shield,
    double: Number.isFinite(input.double) ? clamp(Math.round(input.double!), 0, 9) : base.double,
    skip: Number.isFinite(input.skip) ? clamp(Math.round(input.skip!), 0, 9) : base.skip,
    halve: Number.isFinite(input.halve) ? clamp(Math.round(input.halve!), 0, 9) : base.halve,
  }
}

const startingScore = (mode: GameMode, settings: GameSettings) =>
  mode === 'wager' ? settings.startingBankroll : 0

/**
 * Boards come from the local clue bank — instant, offline and free. The
 * hard-coded sample is only a fallback for an empty or unreadable data/clues.
 */
/** Hide 1 Daily Double in round 1 and 2 in Double Jeopardy (rows 2–5, distinct columns). */
const placeDailyDoubles = (rounds: Category[][]): Category[][] =>
  rounds.map((board, rIdx) => {
    const copy = board.map((c) => ({
      title: c.title,
      clues: c.clues.map((q) => ({ ...q, dailyDouble: false })),
    }))
    const count = rIdx === 0 ? 1 : 2
    const cols = copy.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, count)
    for (const col of cols) {
      const clues = copy[col]?.clues
      if (!clues || clues.length < 2) continue
      // Weighted away from row 0 ($200/$400) just like the real show.
      const row = 1 + Math.floor(Math.random() * (clues.length - 1))
      clues[row]!.dailyDouble = true
    }
    return copy
  })

/** Dummy two-round board where every clue and answer is "Test" for quick playtesting. */
const testBoard = () => {
  const makeRound = (roundIdx: number, offset: number): Category[] =>
    Array.from({ length: 6 }, (_, c) => ({
      title: `TEST ${offset + c + 1}`,
      clues: ROUND_VALUES[roundIdx]!.map((value) => ({
        value,
        prompt: 'Test',
        answer: 'Test',
        acceptable: [],
        played: false,
      })),
    }))
  return {
    id: 'test-board',
    rounds: [makeRound(0, 0), makeRound(1, 6)],
    final: {
      category: 'TEST',
      prompt: 'Test',
      answer: 'Test',
      acceptable: [],
    },
  }
}

export const newGame = (dailyDoubles = true, startNow = false): GameState => {
  const dealt = assembleBoard(startNow)
  const rounds = dealt?.rounds ?? sampleRounds()
  return {
    ...blankGame(),
    phase: startNow ? 'board' : 'lobby',
    rounds: dailyDoubles ? placeDailyDoubles(rounds) : rounds,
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
  answerRevealed: false,
  buzzer: null,
  dailyDouble: null,
  autoOpenBuzzers: false,
  pickerId: null,
  timerEndsAt: null,
  timerDurationMs: null,
  showQr: false,
  tvSoundOn: true,
  teamMode: false,
  gameMode: 'classic',
  wagerClue: null,
  cluePowers: null,
  lastSkippedIds: [],
  settings: { ...DEFAULT_SETTINGS },
  boardId: null,
  final: null,
  generating: null,
  genError: null,
  savedBoards: 0,
  bankFinal: null,
})

const FINAL_STAGES: FinalStage[] = ['category', 'wagers', 'clue', 'writing', 'adjudicate', 'results']
const WAGER_STAGES: WagerClueStage[] = ['wager', 'clue', 'writing', 'judge', 'results']

/** Board & player clients get everything except the answers (plus a private hint if unlocked). */
export const publicView = (s: GameState, forPlayerId?: string | null): PublicState => {
  const { bankFinal: _withheld, ...rest } = s
  const activeClueObj = s.active ? clueAt(s, s.active) : null
  const hidePrompt = s.dailyDouble?.stage === 'wager' || s.wagerClue?.stage === 'wager'
  const showRevealedAnswer = !!(activeClueObj && (s.answerRevealed || s.wagerClue?.stage === 'results'))
  const myHint =
    forPlayerId &&
    activeClueObj &&
    !hidePrompt &&
    s.cluePowers?.hinted.includes(forPlayerId)
      ? makeHintPattern(activeClueObj.answer)
      : null

  const fin = s.final
  const revealedIds = fin?.revealedIds ?? []
  const revealedSet = new Set(revealedIds)

  const publicFinal = fin && (() => {
    const isResults = fin.stage === 'results'
    const isAdjudicate = fin.stage === 'adjudicate'
    const responses: Record<string, string> = {}
    const marks: Record<string, boolean> = {}
    const wagers: Record<string, number> = {}

    if (isResults) {
      Object.assign(responses, fin.responses)
      Object.assign(marks, fin.marks)
      Object.assign(wagers, fin.wagers)
    } else if (isAdjudicate) {
      for (const id of revealedSet) {
        if (id in fin.responses) responses[id] = fin.responses[id]!
        if (id in fin.marks) {
          marks[id] = fin.marks[id]!
          // Only reveal a spotlighted player's wager once the host has marked them ✓ or ✕.
          if (id in fin.wagers) wagers[id] = fin.wagers[id]!
        }
      }
    }

    return {
      stage: fin.stage,
      category: fin.category,
      prompt: revealedFrom(fin.stage, 'clue') ? fin.prompt : null,
      answer: isResults || (isAdjudicate && fin.answerRevealed) ? fin.answer : null,
      wagers,
      wagerReady: fin.wagerReady,
      wagerBy: fin.wagerBy ?? {},
      responses,
      responseReady: Object.keys(fin.responses),
      responseBy: fin.responseBy ?? {},
      marks,
      answerRevealed: !!fin.answerRevealed,
      revealedIds: isAdjudicate || isResults ? revealedIds : [],
      spotlightId: isAdjudicate ? (fin.spotlightId ?? null) : null,
    }
  })()

  const wc = s.wagerClue
  const publicWagerClue = wc && (() => {
    const isResults = wc.stage === 'results'
    const wagers: Record<string, number> = {}
    const responses: Record<string, string> = {}
    if (isResults) {
      Object.assign(wagers, wc.wagers)
      Object.assign(responses, wc.responses)
    } else if (forPlayerId) {
      // Let a player (and their teammates) see their own submitted wager/response without leaking to others.
      if (forPlayerId in wc.wagers) wagers[forPlayerId] = wc.wagers[forPlayerId]!
      if (forPlayerId in wc.responses) responses[forPlayerId] = wc.responses[forPlayerId]!
    }
    return {
      stage: wc.stage,
      difficulty: wc.difficulty,
      wagers,
      wagerReady: wc.wagerReady,
      wagerBy: wc.wagerBy ?? {},
      responses,
      responseReady: Object.keys(wc.responses),
      responseBy: wc.responseBy ?? {},
      marks: isResults ? wc.marks : {},
      deltas: isResults ? wc.deltas : undefined,
    }
  })()

  return {
    ...rest,
    revealedAnswer: showRevealedAnswer ? activeClueObj!.answer : null,
    myHint,
    // Keep staged lobby boards private to the host until the game actually starts.
    rounds:
      s.phase === 'lobby'
        ? [[], []]
        : s.rounds.map((board, rIdx) =>
            board.map((c, cIdx) => ({
              title: c.title,
              clues: c.clues.map(({ value, prompt, played }, qIdx) => ({
                value,
                prompt:
                  hidePrompt &&
                  rIdx === s.round &&
                  s.active?.cat === cIdx &&
                  s.active?.clue === qIdx
                    ? ''
                    : prompt,
                played,
              })),
            })),
          ),
    final: publicFinal,
    wagerClue: publicWagerClue,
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

  /** Stage (or start) a built/generated board, keeping the roster and settings. */
  installBoard(
    board: {
      id: string
      rounds: Category[][]
      final?: { category: string; prompt: string; answer: string; acceptable: string[] }
    },
    startNow = false,
  ) {
    const autoOpenBuzzers = this.state.autoOpenBuzzers
    const tvSoundOn = this.state.tvSoundOn
    const teamMode = this.state.teamMode
    const gameMode = this.state.gameMode
    const settings = { ...this.state.settings }
    const initScore = startingScore(gameMode, settings)
    const players = this.state.players.map((p) => ({
      ...p,
      score: initScore,
      powerUps: startingPowers(p.junior),
    }))
    // blankGame, not newGame: newGame deals from the bank and marks those
    // categories played, which would burn a random 12 every time the host
    // installs a board they chose themselves.
    this.state = {
      ...blankGame(),
      phase: startNow ? 'board' : 'lobby',
      players,
      autoOpenBuzzers,
      tvSoundOn,
      teamMode,
      gameMode,
      settings,
      rounds: settings.dailyDoubles && gameMode === 'classic' ? placeDailyDoubles(board.rounds) : board.rounds,
      boardId: board.id,
      bankFinal: board.final ?? null,
    }
    this.history = []
  }

  /** Adopt a state loaded from disk. Undo history does not survive a restart. */
  restore(state: GameState) {
    const settings = sanitizeSettings(state.settings)
    const gameMode: GameMode = state.gameMode === 'wager' ? 'wager' : 'classic'
    this.state = {
      ...state,
      players: (state.players ?? []).map((p) => ({
        ...p,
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
      wagerClue: state.wagerClue ?? null,
      cluePowers: state.cluePowers ?? null,
      lastSkippedIds: state.lastSkippedIds ?? [],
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
  apply(msg: ClientMsg, from: 'board' | 'host' | 'player'): boolean {
    const s = this.state

    switch (msg.t) {
      case 'cursor:move': {
        if (from === 'player' || s.phase !== 'board') return false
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
        if (from === 'player' || s.phase !== 'board') return false
        if (s.active || s.final) return false
        if (!clueAt(s, { cat: msg.cat, clue: msg.clue })) return false
        s.cursor = { cat: msg.cat, clue: msg.clue }
        return true
      }

      case 'cursor:select': {
        if (from === 'player' || s.phase !== 'board') return false
        if (s.active || s.final) return false
        const clue = clueAt(s, s.cursor)
        if (!clue || clue.played) return false
        this.snapshot()
        s.active = { ...s.cursor }
        s.answerRevealed = false
        s.showQr = false
        s.phase = 'clue'
        s.cluePowers = blankCluePowers()
        if (s.gameMode === 'wager') {
          s.dailyDouble = null
          s.buzzer = null
          this.clearTimer()
          s.wagerClue = {
            stage: 'wager',
            difficulty: s.cursor.clue + 1,
            wagers: {},
            wagerReady: [],
            wagerBy: {},
            responses: {},
            responseBy: {},
            marks: {},
          }
        } else if (clue.dailyDouble && s.players.length > 0) {
          s.wagerClue = null
          s.dailyDouble = {
            stage: 'wager',
            playerId: s.pickerId ?? s.players[0]!.id,
            wager: 0,
          }
          s.buzzer = null
          s.timerEndsAt = null
          s.timerDurationMs = null
        } else {
          s.wagerClue = null
          s.dailyDouble = null
          s.buzzer = {
            open: s.autoOpenBuzzers,
            winnerId: null,
            lockedOut: [],
            frozenUntil: {},
            frozenBy: {},
          }
          if (s.autoOpenBuzzers) {
            this.setTimer(s.settings.buzzOpenSec * 1000)
          } else {
            this.clearTimer()
          }
        }
        return true
      }

      case 'clue:close': {
        if (from === 'player') return false
        if (!s.active) return false
        this.snapshot()
        // If the answer was already revealed on the TV, closing finishes the clue
        // instead of putting an already-spoiled clue back on the board.
        if (s.answerRevealed || s.wagerClue?.stage === 'results') {
          this.closeActive()
        } else {
          s.active = null
          s.answerRevealed = false
          s.buzzer = null
          s.dailyDouble = null
          s.wagerClue = null
          s.cluePowers = null
          s.timerEndsAt = null
          s.timerDurationMs = null
          s.phase = 'board'
        }
        return true
      }

      case 'dd:player': {
        if (from !== 'host' || !s.dailyDouble || s.dailyDouble.stage !== 'wager') return false
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        if (s.dailyDouble.playerId === msg.playerId) return false
        s.dailyDouble.playerId = msg.playerId
        return true
      }

      case 'dd:wager': {
        if (from === 'board' || !s.dailyDouble || s.dailyDouble.stage !== 'wager') return false
        const player = s.players.find((p) => p.id === s.dailyDouble!.playerId)
        if (!player || !Number.isFinite(msg.amount)) return false
        this.snapshot()
        const cap = dailyDoubleCap(player.score, s.round)
        s.dailyDouble.wager = clamp(Math.round(msg.amount), 0, cap)
        s.dailyDouble.stage = 'clue'
        return true
      }

      case 'buzz:open': {
        if (from === 'player' || !s.active || s.answerRevealed || s.dailyDouble) return false
        const buzzer = s.buzzer ?? {
          open: false,
          winnerId: null,
          lockedOut: [],
          frozenUntil: {},
          frozenBy: {},
        }
        const anyoneLeft =
          s.players.length === 0 || s.players.some((p) => !buzzer.lockedOut.includes(p.id))
        if (!anyoneLeft) return false
        // Prune already-expired freezes while keeping active early-buzz penalties intact.
        const now = Date.now()
        const frozenUntil: Record<string, number> = {}
        const frozenBy: Record<string, string> = {}
        for (const [id, until] of Object.entries(buzzer.frozenUntil ?? {})) {
          if (until > now) {
            frozenUntil[id] = until
            if (buzzer.frozenBy?.[id]) frozenBy[id] = buzzer.frozenBy[id]!
          }
        }
        s.buzzer = {
          ...buzzer,
          open: true,
          winnerId: null,
          winnerBy: null,
          winnerClientId: null,
          frozenUntil,
          frozenBy,
        }
        const dur =
          (buzzer.lockedOut.length > 0 ? s.settings.buzzStealSec : s.settings.buzzOpenSec) * 1000
        this.setTimer(dur, now)
        return true
      }

      case 'buzz:lock': {
        if (from !== 'host' || !s.active || !s.buzzer || !s.buzzer.open) return false
        s.buzzer.open = false
        this.clearTimer()
        return true
      }

      case 'buzz:clear': {
        if (from !== 'host' || !s.active || !s.buzzer || !s.buzzer.winnerId) return false
        s.buzzer.winnerId = null
        s.buzzer.winnerBy = null
        s.buzzer.winnerClientId = null
        s.buzzer.frozenUntil = {}
        s.buzzer.frozenBy = {}
        s.buzzer.open =
          s.players.length === 0 || s.players.some((p) => !s.buzzer!.lockedOut.includes(p.id))
        if (s.buzzer.open) {
          const dur =
            (s.buzzer.lockedOut.length > 0 ? s.settings.buzzStealSec : s.settings.buzzOpenSec) * 1000
          this.setTimer(dur)
        } else {
          this.clearTimer()
        }
        return true
      }

      case 'buzzer:autoOpen': {
        if (from !== 'host') return false
        if (s.autoOpenBuzzers === msg.enabled) return false
        s.autoOpenBuzzers = msg.enabled
        return true
      }

      case 'game:teamMode': {
        if (from !== 'host' || s.phase !== 'lobby') return false
        if (s.teamMode === msg.enabled) return false
        this.snapshot()
        s.teamMode = msg.enabled
        return true
      }

      case 'game:mode': {
        if (from !== 'host' || s.phase !== 'lobby') return false
        if (s.gameMode === msg.mode) return false
        this.snapshot()
        s.gameMode = msg.mode
        const initScore = startingScore(msg.mode, s.settings)
        for (const p of s.players) p.score = initScore
        if (s.rounds[0]?.length) {
          s.rounds =
            msg.mode === 'classic' && s.settings.dailyDoubles
              ? placeDailyDoubles(s.rounds)
              : s.rounds.map((board) =>
                  board.map((c) => ({
                    title: c.title,
                    clues: c.clues.map((q) => ({ ...q, dailyDouble: false })),
                  })),
                )
        }
        return true
      }

      case 'player:junior': {
        if (from !== 'host') return false
        const player = s.players.find((p) => p.id === msg.id)
        if (!player || !!player.junior === msg.junior) return false
        this.snapshot()
        player.junior = msg.junior
        if (s.phase === 'lobby') {
          player.powerUps = startingPowers(msg.junior)
        } else {
          const cur = sanitizePowers(player.powerUps, !msg.junior)
          const kinds: PowerUpKind[] = ['hint', 'shield', 'double', 'skip', 'halve']
          for (const k of kinds) {
            if (msg.junior) {
              cur[k] = clamp(cur[k] + (JUNIOR_POWERS[k] - STANDARD_POWERS[k]), 0, 9)
            } else {
              cur[k] = Math.min(cur[k], STANDARD_POWERS[k])
            }
          }
          player.powerUps = cur
        }
        return true
      }

      case 'power:use': {
        if (from === 'board') return false
        if (!s.active || s.answerRevealed || !s.cluePowers) return false
        if (s.gameMode === 'classic' && !s.settings.classicPowerUps) return false
        if (s.wagerClue && (s.wagerClue.stage === 'judge' || s.wagerClue.stage === 'results')) return false
        const player = s.players.find((p) => p.id === msg.playerId)
        if (!player) return false
        if (s.cluePowers.skipped.includes(player.id)) return false
        const powers = sanitizePowers(player.powerUps, player.junior)
        if ((powers[msg.kind] ?? 0) <= 0) return false

        const isWager = !!s.wagerClue
        const isPreClue = isWager
          ? s.wagerClue!.stage === 'wager'
          : s.dailyDouble?.stage === 'wager'
        const isPostClue = isWager
          ? s.wagerClue!.stage === 'clue' || s.wagerClue!.stage === 'writing'
          : s.dailyDouble
            ? s.dailyDouble.stage === 'clue'
            : true
        const buzzWon = !isWager && !s.dailyDouble && !!s.buzzer?.winnerId
        let target: { id: string; name: string } | undefined

        if (msg.kind === 'hint') {
          // Post-clue only: needs the clue visible.
          if (!isPostClue) return false
          if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
          if (s.cluePowers.hinted.includes(player.id)) return false
          if (s.buzzer?.lockedOut.includes(player.id)) return false
        } else if (msg.kind === 'shield') {
          // Post-clue only in Wager Mode / Daily Double (emergency save once you see the clue).
          if (!isPostClue) return false
          if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
          if (s.cluePowers.shielded.includes(player.id)) return false
          if (s.buzzer?.lockedOut.includes(player.id)) return false
        } else if (msg.kind === 'double') {
          // Pre-clue gamble in Wager Mode / Daily Double; pre-buzz in Classic Mode.
          if ((isWager || s.dailyDouble) && !isPreClue) return false
          if (buzzWon) return false
          if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
          if (s.cluePowers.doubled.includes(player.id)) return false
          if (s.buzzer?.lockedOut.includes(player.id)) return false
        } else if (msg.kind === 'skip') {
          // Pre-clue only in Wager Mode (freeze before betting/writing); pre-buzz in Classic Mode.
          if (isWager && !isPreClue) return false
          if (buzzWon) return false
          if (!msg.targetId || msg.targetId === player.id) return false
          // Don't freeze the sole Daily Double player out of their own Daily Double.
          if (s.dailyDouble?.playerId === msg.targetId) return false
          if (s.cluePowers.skipped.includes(msg.targetId)) return false
          if (s.lastSkippedIds.includes(msg.targetId)) return false
          const found = s.players.find((p) => p.id === msg.targetId)
          if (!found) return false
          target = found
        } else if (msg.kind === 'halve') {
          // Post-clue only in Wager Mode / Daily Double (after bets are locked so target can't dodge by raising).
          if ((isWager || s.dailyDouble) && !isPostClue) return false
          if (!msg.targetId || msg.targetId === player.id) return false
          if (s.cluePowers.halved.includes(msg.targetId) || s.cluePowers.skipped.includes(msg.targetId)) {
            return false
          }
          const found = s.players.find((p) => p.id === msg.targetId)
          if (!found) return false
          target = found
        }

        this.snapshot()
        powers[msg.kind] -= 1
        player.powerUps = powers

        if (msg.kind === 'hint') {
          s.cluePowers.hinted.push(player.id)
        } else if (msg.kind === 'shield') {
          s.cluePowers.shielded.push(player.id)
        } else if (msg.kind === 'double') {
          s.cluePowers.doubled.push(player.id)
        } else if (msg.kind === 'skip' && target) {
          s.cluePowers.skipped.push(target.id)
          if (s.wagerClue) {
            delete s.wagerClue.wagers[target.id]
            s.wagerClue.wagerReady = s.wagerClue.wagerReady.filter((id) => id !== target!.id)
            delete s.wagerClue.responses[target.id]
            delete s.wagerClue.marks[target.id]
          }
          if (s.buzzer) {
            if (!s.buzzer.lockedOut.includes(target.id)) s.buzzer.lockedOut.push(target.id)
            if (s.buzzer.winnerId === target.id) {
              s.buzzer.winnerId = null
              s.buzzer.winnerBy = null
              s.buzzer.winnerClientId = null
              s.buzzer.open = s.players.some((p) => !s.buzzer!.lockedOut.includes(p.id))
              if (s.buzzer.open) {
                const dur =
                  (s.buzzer.lockedOut.length > 0 ? s.settings.buzzStealSec : s.settings.buzzOpenSec) * 1000
                this.setTimer(dur)
              } else {
                this.clearTimer()
              }
            }
          }
        } else if (msg.kind === 'halve' && target) {
          s.cluePowers.halved.push(target.id)
        }

        s.cluePowers.lastEvent = {
          id: nanoid(6),
          kind: msg.kind,
          byId: player.id,
          byName: player.name,
          ...(target ? { targetId: target.id, targetName: target.name } : {}),
        }
        return true
      }

      case 'wager:bet': {
        if (from === 'board' || !s.wagerClue || s.wagerClue.stage !== 'wager') return false
        const player = s.players.find((p) => p.id === msg.playerId)
        if (!player || !Number.isFinite(msg.amount)) return false
        if (s.cluePowers?.skipped.includes(player.id)) return false
        const amount = clamp(
          Math.round(msg.amount),
          wagerClueMin(player.score, s.wagerClue.difficulty, s.round),
          wagerClueCap(player.score, s.wagerClue.difficulty, s.round),
        )
        const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
        const alreadyReady = s.wagerClue.wagerReady.includes(player.id)
        if (
          alreadyReady &&
          s.wagerClue.wagers[player.id] === amount &&
          (!by || s.wagerClue.wagerBy?.[player.id] === by)
        ) {
          return false
        }
        if (from === 'host') this.snapshot()
        s.wagerClue.wagers[player.id] = amount
        if (!alreadyReady) s.wagerClue.wagerReady.push(player.id)
        s.wagerClue.wagerBy = s.wagerClue.wagerBy ?? {}
        if (by) s.wagerClue.wagerBy[player.id] = by
        else delete s.wagerClue.wagerBy[player.id]
        return true
      }

      case 'wager:response': {
        if (from === 'board' || !s.wagerClue || s.wagerClue.stage !== 'writing') return false
        if (from === 'player' && s.timerEndsAt !== null && Date.now() > s.timerEndsAt + 1500) {
          return false
        }
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        if (s.cluePowers?.skipped.includes(msg.playerId)) return false
        const text = msg.text.trim().slice(0, 120)
        if (!text) return false
        const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
        if (
          s.wagerClue.responses[msg.playerId] === text &&
          (!by || s.wagerClue.responseBy?.[msg.playerId] === by)
        ) {
          return false
        }
        s.wagerClue.responses[msg.playerId] = text
        s.wagerClue.responseBy = s.wagerClue.responseBy ?? {}
        if (by) s.wagerClue.responseBy[msg.playerId] = by
        else delete s.wagerClue.responseBy[msg.playerId]
        return true
      }

      case 'wager:mark': {
        if (from !== 'host' || !s.wagerClue || s.wagerClue.stage !== 'judge') return false
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        if (s.cluePowers?.skipped.includes(msg.playerId)) return false
        this.snapshot()
        s.wagerClue.marks[msg.playerId] = msg.correct
        return true
      }

      case 'wager:advance': {
        if (from !== 'host' || !s.active || !s.wagerClue) return false
        this.snapshot()
        if (s.wagerClue.stage === 'results') {
          this.closeActive()
          return true
        }
        const next = WAGER_STAGES[WAGER_STAGES.indexOf(s.wagerClue.stage) + 1]
        if (!next) return false
        if (next === 'clue') {
          // Ensure every non-skipped player has at least the minimum bet locked in.
          for (const p of s.players) {
            if (s.cluePowers?.skipped.includes(p.id)) continue
            if (!(p.id in s.wagerClue.wagers)) {
              s.wagerClue.wagers[p.id] = wagerClueMin(p.score, s.wagerClue.difficulty, s.round)
            }
          }
          this.clearTimer()
        } else if (next === 'writing') {
          this.setTimer(s.settings.wagerAnswerSec * 1000)
        } else if (next === 'judge') {
          this.clearTimer()
        } else if (next === 'results') {
          const deltas: Record<string, number> = {}
          for (const p of s.players) {
            if (s.cluePowers?.skipped.includes(p.id)) {
              deltas[p.id] = 0
              continue
            }
            const rawWager =
              s.wagerClue.wagers[p.id] ?? wagerClueMin(p.score, s.wagerClue.difficulty, s.round)
            const isHalved = !!s.cluePowers?.halved.includes(p.id)
            const isDoubled = !!s.cluePowers?.doubled.includes(p.id)
            const isShielded = !!s.cluePowers?.shielded.includes(p.id)
            const effWager = isHalved ? Math.round(rawWager / 2) : rawWager
            const mark = s.wagerClue.marks[p.id]
            let delta = 0
            if (mark === true) {
              delta = isDoubled ? effWager * 2 : effWager
            } else if (mark === false) {
              if (isShielded) {
                delta = 0
              } else {
                delta = -(p.junior && s.settings.juniorHalfPenalty ? Math.round(effWager / 2) : effWager)
              }
            }
            p.score += delta
            deltas[p.id] = delta
          }
          s.wagerClue.deltas = deltas
          s.answerRevealed = true
          this.clearTimer()
        }
        s.wagerClue.stage = next
        return true
      }

      case 'buzz': {
        if (
          from !== 'player' ||
          !s.active ||
          s.answerRevealed ||
          !s.buzzer ||
          s.buzzer.winnerId
        ) {
          return false
        }
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        if (s.buzzer.lockedOut.includes(msg.playerId)) return false

        const now = Date.now()
        // If the buzz-in window timer already expired, lock buzzers and ignore late taps.
        if (s.timerEndsAt !== null && now >= s.timerEndsAt) {
          if (s.buzzer.open) {
            s.buzzer.open = false
            return true
          }
          return false
        }

        const frozenUntil = s.buzzer.frozenUntil?.[msg.playerId] ?? 0
        // Buzzing before the host opens buzzers — or mashing while frozen — applies/resets
        // the configured freeze penalty (whole team in Team Mode) when enabled.
        if (!s.buzzer.open || (s.settings.earlyBuzzFreeze && now < frozenUntil)) {
          if (!s.settings.earlyBuzzFreeze) return false
          s.buzzer.frozenUntil = {
            ...(s.buzzer.frozenUntil ?? {}),
            [msg.playerId]: now + s.settings.freezeMs,
          }
          if (s.teamMode) {
            const by = msg.by?.trim().slice(0, 20)
            s.buzzer.frozenBy = { ...(s.buzzer.frozenBy ?? {}) }
            if (by) s.buzzer.frozenBy[msg.playerId] = by
            else delete s.buzzer.frozenBy[msg.playerId]
          }
          return true
        }

        s.buzzer.winnerId = msg.playerId
        s.buzzer.winnerBy = s.teamMode ? msg.by?.trim().slice(0, 20) || null : null
        s.buzzer.winnerClientId = msg.clientId?.trim().slice(0, 40) || null
        s.buzzer.open = false
        this.setTimer(s.settings.buzzAnswerSec * 1000, now)
        return true
      }

      case 'qr:toggle': {
        if (from === 'player') return false
        s.showQr = !s.showQr
        return true
      }

      case 'tv:sound': {
        if (from === 'player') return false
        if (s.tvSoundOn === msg.enabled) return false
        s.tvSoundOn = msg.enabled
        return true
      }

      case 'settings:update': {
        if (from !== 'host') return false
        const prevBankroll = s.settings.startingBankroll
        const next = sanitizeSettings({ ...s.settings, ...msg.patch })
        if (JSON.stringify(next) === JSON.stringify(s.settings)) return false
        s.settings = next
        if (!next.timersEnabled) this.clearTimer()
        if (!next.earlyBuzzFreeze && s.buzzer) {
          s.buzzer.frozenUntil = {}
          s.buzzer.frozenBy = {}
        }
        if (s.phase === 'lobby' && s.gameMode === 'wager' && next.startingBankroll !== prevBankroll) {
          for (const p of s.players) p.score = next.startingBankroll
        }
        return true
      }

      case 'award': {
        if (from !== 'host' || !s.active || s.answerRevealed || s.wagerClue) return false
        if (s.dailyDouble?.stage === 'wager') return false
        const player = s.players.find((p) => p.id === msg.playerId)
        const clue = clueAt(s, s.active)
        if (!player || !clue) return false
        this.snapshot()
        const base = s.dailyDouble ? s.dailyDouble.wager : clue.value
        const isHalved = !!s.cluePowers?.halved.includes(player.id)
        const isDoubled = !!s.cluePowers?.doubled.includes(player.id)
        const isShielded = !!s.cluePowers?.shielded.includes(player.id)
        if (msg.correct) {
          let gain = isHalved ? Math.round(base / 2) : base
          if (isDoubled) gain *= 2
          player.score += gain
        } else {
          const loss = isShielded
            ? 0
            : player.junior && s.settings.juniorHalfPenalty
              ? Math.round(base / 2)
              : base
          player.score -= loss
        }
        if (msg.correct) {
          s.pickerId = msg.playerId
          this.closeActive()
        } else if (s.dailyDouble) {
          // No steals on a Daily Double — reveal the answer on the TV.
          s.answerRevealed = true
          s.timerEndsAt = null
          s.timerDurationMs = null
        } else if (s.buzzer) {
          // A wrong answer leaves the clue open so someone else can steal it,
          // locking out the player who missed and re-opening buzzers for others.
          if (!s.buzzer.lockedOut.includes(msg.playerId)) {
            s.buzzer.lockedOut.push(msg.playerId)
          }
          s.buzzer.winnerId = null
          s.buzzer.winnerBy = null
          s.buzzer.winnerClientId = null
          s.buzzer.frozenUntil = {}
          s.buzzer.frozenBy = {}
          s.buzzer.open = s.players.some((p) => !s.buzzer!.lockedOut.includes(p.id))
          if (s.buzzer.open) {
            this.setTimer(s.settings.buzzStealSec * 1000)
          } else {
            this.clearTimer()
          }
        }
        return true
      }

      case 'pass': {
        if (from !== 'host' || !s.active) return false
        this.snapshot()
        // First tap reveals the answer on the TV; second tap returns to the board.
        if (!s.answerRevealed) {
          s.answerRevealed = true
          s.buzzer = null
          s.timerEndsAt = null
          s.timerDurationMs = null
        } else {
          this.closeActive()
        }
        return true
      }

      case 'player:add': {
        if (from !== 'host') return false
        const name = msg.name.trim().slice(0, 20)
        if (!name || s.players.length >= 8) return false
        this.snapshot()
        s.players.push({
          id: nanoid(8),
          name,
          score: startingScore(s.gameMode, s.settings),
          junior: false,
          powerUps: startingPowers(false),
        })
        return true
      }

      case 'player:remove': {
        if (from !== 'host') return false
        const i = s.players.findIndex((p) => p.id === msg.id)
        if (i < 0) return false
        this.snapshot()
        s.players.splice(i, 1)
        if (s.pickerId === msg.id) s.pickerId = null
        if (s.dailyDouble?.playerId === msg.id) s.dailyDouble.playerId = s.players[0]?.id ?? null
        s.lastSkippedIds = s.lastSkippedIds.filter((id) => id !== msg.id)
        if (s.cluePowers) {
          s.cluePowers.hinted = s.cluePowers.hinted.filter((id) => id !== msg.id)
          s.cluePowers.shielded = s.cluePowers.shielded.filter((id) => id !== msg.id)
          s.cluePowers.doubled = s.cluePowers.doubled.filter((id) => id !== msg.id)
          s.cluePowers.skipped = s.cluePowers.skipped.filter((id) => id !== msg.id)
          s.cluePowers.halved = s.cluePowers.halved.filter((id) => id !== msg.id)
        }
        if (s.wagerClue) {
          delete s.wagerClue.wagers[msg.id]
          s.wagerClue.wagerReady = s.wagerClue.wagerReady.filter((id) => id !== msg.id)
          delete s.wagerClue.responses[msg.id]
          delete s.wagerClue.marks[msg.id]
        }
        if (s.buzzer) {
          s.buzzer.lockedOut = s.buzzer.lockedOut.filter((id) => id !== msg.id)
          if (s.buzzer.frozenUntil) delete s.buzzer.frozenUntil[msg.id]
          if (s.buzzer.frozenBy) delete s.buzzer.frozenBy[msg.id]
          if (s.buzzer.winnerId === msg.id) {
            s.buzzer.winnerId = null
            s.buzzer.winnerBy = null
            s.buzzer.winnerClientId = null
            s.buzzer.open = s.players.some((p) => !s.buzzer!.lockedOut.includes(p.id))
            if (s.buzzer.open) {
              const dur =
                (s.buzzer.lockedOut.length > 0 ? s.settings.buzzStealSec : s.settings.buzzOpenSec) * 1000
              this.setTimer(dur)
            } else {
              this.clearTimer()
            }
          }
        }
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

      case 'scores:reset': {
        if (from !== 'host' || s.players.length === 0) return false
        const initScore = startingScore(s.gameMode, s.settings)
        if (s.players.every((p) => p.score === initScore)) return false
        this.snapshot()
        for (const p of s.players) p.score = initScore
        return true
      }

      case 'round:next': {
        if (from !== 'host' || s.final || s.round >= s.rounds.length - 1) return false
        this.snapshot()
        s.round += 1
        s.cursor = { cat: 0, clue: 0 }
        s.active = null
        s.buzzer = null
        s.dailyDouble = null
        s.wagerClue = null
        s.cluePowers = null
        s.lastSkippedIds = []
        s.timerEndsAt = null
        s.timerDurationMs = null
        s.showQr = false
        for (const p of s.players) p.powerUps = startingPowers(p.junior)
        s.phase = 'board'
        return true
      }

      case 'final:start': {
        if (from !== 'host' || s.final || s.players.length === 0) return false
        this.snapshot()
        s.final = {
          ...(s.bankFinal ?? sampleFinal()),
          stage: 'category',
          wagers: {},
          wagerReady: [],
          wagerBy: {},
          responses: {},
          responseBy: {},
          marks: {},
          answerRevealed: false,
          revealedIds: [],
          spotlightId: null,
        }
        for (const p of s.players) s.final.wagers[p.id] = 0
        s.active = null
        s.buzzer = null
        s.dailyDouble = null
        s.timerEndsAt = null
        s.timerDurationMs = null
        s.showQr = false
        s.phase = 'final'
        return true
      }

      case 'final:wager': {
        if (from === 'board' || !s.final || s.final.stage !== 'wagers') return false
        const player = s.players.find((p) => p.id === msg.playerId)
        if (!player || !Number.isFinite(msg.amount)) return false
        const amount = clamp(Math.round(msg.amount), 0, wagerCap(player.score))
        const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
        const alreadyReady = s.final.wagerReady.includes(player.id)
        if (alreadyReady && s.final.wagers[player.id] === amount && (!by || s.final.wagerBy?.[player.id] === by)) {
          return false
        }
        if (from === 'host') this.snapshot()
        s.final.wagers[player.id] = amount
        if (!alreadyReady) s.final.wagerReady.push(player.id)
        s.final.wagerBy = s.final.wagerBy ?? {}
        if (by) s.final.wagerBy[player.id] = by
        else delete s.final.wagerBy[player.id]
        return true
      }

      case 'final:response': {
        if (from === 'board' || !s.final || s.final.stage !== 'writing') return false
        if (from === 'player' && s.timerEndsAt !== null && Date.now() > s.timerEndsAt + 1500) {
          return false
        }
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        const text = msg.text.trim().slice(0, 120)
        if (!text) return false
        const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
        if (s.final.responses[msg.playerId] === text && (!by || s.final.responseBy?.[msg.playerId] === by)) {
          return false
        }
        s.final.responses[msg.playerId] = text
        s.final.responseBy = s.final.responseBy ?? {}
        if (by) s.final.responseBy[msg.playerId] = by
        else delete s.final.responseBy[msg.playerId]
        return true
      }

      case 'final:mark': {
        if (from !== 'host' || !s.final || s.final.stage !== 'adjudicate') return false
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        this.snapshot()
        s.final.marks[msg.playerId] = msg.correct
        return true
      }

      case 'final:revealAnswer': {
        if (from !== 'host' || !s.final || s.final.stage !== 'adjudicate') return false
        if (s.final.answerRevealed) return false
        this.snapshot()
        s.final.answerRevealed = true
        return true
      }

      case 'final:revealPlayer': {
        if (from !== 'host' || !s.final || s.final.stage !== 'adjudicate') return false
        if (!s.players.some((p) => p.id === msg.playerId)) return false
        const revealed = s.final.revealedIds ?? []
        if (revealed.includes(msg.playerId) && s.final.spotlightId === msg.playerId) return false
        this.snapshot()
        if (!revealed.includes(msg.playerId)) {
          s.final.revealedIds = [...revealed, msg.playerId]
        }
        s.final.spotlightId = msg.playerId
        return true
      }

      case 'final:advance': {
        if (from !== 'host' || !s.final) return false
        const next = FINAL_STAGES[FINAL_STAGES.indexOf(s.final.stage) + 1]
        if (!next) return false
        this.snapshot()
        // Timer only starts once the host finishes reading the clue and opens answer entry.
        if (next === 'writing') {
          this.setTimer(s.settings.finalSec * 1000)
        } else {
          this.clearTimer()
        }
        if (next === 'results') {
          for (const p of s.players) {
            const mark = s.final.marks[p.id]
            if (mark === undefined) continue
            p.score += mark ? (s.final.wagers[p.id] ?? 0) : -(s.final.wagers[p.id] ?? 0)
          }
          s.final.answerRevealed = true
          s.final.spotlightId = null
          s.phase = 'done'
        }
        s.final.stage = next
        return true
      }

      case 'game:lobby': {
        if (from !== 'host') return false
        this.snapshot()
        const autoOpenBuzzers = s.autoOpenBuzzers
        const tvSoundOn = s.tvSoundOn
        const teamMode = s.teamMode
        const gameMode = s.gameMode
        const settings = { ...s.settings }
        const initScore = startingScore(gameMode, settings)
        const players = s.players.map((p) => ({
          ...p,
          score: initScore,
          powerUps: startingPowers(p.junior),
        }))
        this.state = {
          ...blankGame(),
          players,
          autoOpenBuzzers,
          tvSoundOn,
          teamMode,
          gameMode,
          settings,
        }
        return true
      }

      case 'game:start': {
        if (from !== 'host' || s.phase !== 'lobby' || !s.rounds[0]?.length) return false
        this.snapshot()
        const initScore = startingScore(s.gameMode, s.settings)
        for (const p of s.players) {
          p.score = initScore
          p.powerUps = startingPowers(p.junior)
        }
        const hasDD = s.rounds.some((b) => b.some((c) => c.clues.some((q) => q.dailyDouble)))
        if (s.gameMode === 'classic' && s.settings.dailyDoubles && !hasDD) {
          s.rounds = placeDailyDoubles(s.rounds)
        } else if ((s.gameMode === 'wager' || !s.settings.dailyDoubles) && hasDD) {
          s.rounds = s.rounds.map((board) =>
            board.map((c) => ({
              title: c.title,
              clues: c.clues.map((q) => ({ ...q, dailyDouble: false })),
            })),
          )
        }
        s.round = 0
        s.cursor = { cat: 0, clue: 0 }
        s.active = null
        s.showQr = false
        s.phase = 'board'
        return true
      }

      case 'game:new': {
        if (from !== 'host') return false
        this.snapshot()
        const autoOpenBuzzers = s.autoOpenBuzzers
        const tvSoundOn = s.tvSoundOn
        const teamMode = s.teamMode
        const gameMode = s.gameMode
        const settings = { ...s.settings }
        const initScore = startingScore(gameMode, settings)
        const players = s.players.map((p) => ({
          ...p,
          score: initScore,
          powerUps: startingPowers(p.junior),
        }))
        this.state = {
          ...newGame(settings.dailyDoubles && gameMode === 'classic', false),
          players,
          autoOpenBuzzers,
          tvSoundOn,
          teamMode,
          gameMode,
          settings,
        }
        return true
      }

      case 'game:test': {
        if (from !== 'host') return false
        this.installBoard(testBoard(), false)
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

  private closeActive() {
    const s = this.state
    if (!s.active) return
    const clue = clueAt(s, s.active)
    if (clue) clue.played = true
    s.lastSkippedIds = [...(s.cluePowers?.skipped ?? [])]
    s.active = null
    s.answerRevealed = false
    s.buzzer = null
    s.dailyDouble = null
    s.wagerClue = null
    s.cluePowers = null
    s.timerEndsAt = null
    s.timerDurationMs = null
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
