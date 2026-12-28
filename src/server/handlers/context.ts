import type { ScoringModifiers } from '../../shared/rules.js'
import type { Category } from '../../shared/types.js'
import {
  activeBoard,
  DEFAULT_SETTINGS,
  ROUND_VALUES,
  startingPowers,
  type CluePowers,
  type FinalStage,
  type GameMode,
  type GameSettings,
  type GameState,
  type PowerInventory,
} from '../../shared/types.js'
import { assembleBoard } from '../bank.js'
import { sampleRounds } from '../sampleBoard.js'

export type ClientRole = 'board' | 'host' | 'player'

export type BoardInstallInput = {
  id: string
  rounds: Category[][]
  final?: { category: string; prompt: string; answer: string; acceptable: string[] }
}

export type ReopenBuzzersOpts = {
  /** Clear early-buzz freezes (buzz:clear, wrong answer steal). */
  clearFreezes?: boolean
  /** Keep active early-buzz penalties while pruning expired ones (buzz:open). */
  pruneFreezes?: boolean
  /** Allow opening buzzers even when no players have joined yet (buzz:open, buzz:clear). */
  allowEmpty?: boolean
  /** Anchor timestamp for freeze pruning and timer calculation. */
  now?: number
}

export interface HandlerCtx {
  readonly state: GameState
  snapshot(): void
  setTimer(durationMs: number, now?: number): void
  clearTimer(): void
  closeActive(): void
  reopenBuzzers(opts?: ReopenBuzzersOpts): boolean
  installBoard(board: BoardInstallInput, startNow?: boolean): void
  resetSession(overrides?: Partial<GameState>): void
}

export const FINAL_STAGES: FinalStage[] = [
  'category',
  'wagers',
  'clue',
  'writing',
  'adjudicate',
  'results',
]

export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

export const clueAt = (s: GameState, at: { cat: number; clue: number }) =>
  activeBoard(s)[at.cat]?.clues[at.clue]

export const sanitizeSettings = (input?: Partial<GameSettings>): GameSettings => ({
  timersEnabled:
    typeof input?.timersEnabled === 'boolean' ? input.timersEnabled : DEFAULT_SETTINGS.timersEnabled,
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
    typeof input?.earlyBuzzFreeze === 'boolean'
      ? input.earlyBuzzFreeze
      : DEFAULT_SETTINGS.earlyBuzzFreeze,
  freezeMs: Number.isFinite(input?.freezeMs)
    ? clamp(Math.round(input!.freezeMs!), 250, 5000)
    : DEFAULT_SETTINGS.freezeMs,
  dailyDoubles:
    typeof input?.dailyDoubles === 'boolean' ? input.dailyDoubles : DEFAULT_SETTINGS.dailyDoubles,
  startingBankroll: Number.isFinite(input?.startingBankroll)
    ? clamp(Math.round(input!.startingBankroll!), 500, 10000)
    : DEFAULT_SETTINGS.startingBankroll,
  wagerAnswerSec: Number.isFinite(input?.wagerAnswerSec)
    ? clamp(Math.round(input!.wagerAnswerSec!), 5, 90)
    : DEFAULT_SETTINGS.wagerAnswerSec,
  juniorHalfPenalty:
    typeof input?.juniorHalfPenalty === 'boolean'
      ? input.juniorHalfPenalty
      : DEFAULT_SETTINGS.juniorHalfPenalty,
  classicPowerUps:
    typeof input?.classicPowerUps === 'boolean'
      ? input.classicPowerUps
      : DEFAULT_SETTINGS.classicPowerUps,
})

export const blankCluePowers = (): CluePowers => ({
  hinted: [],
  shielded: [],
  doubled: [],
  skipped: [],
  halved: [],
  lastEvent: null,
})

export const sanitizePowers = (input?: Partial<PowerInventory>, junior?: boolean): PowerInventory => {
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

export const startingScore = (mode: GameMode, settings: GameSettings) =>
  mode === 'wager' ? settings.startingBankroll : 0

export const scoringModsFor = (
  s: GameState,
  player: { id: string; junior?: boolean },
): ScoringModifiers => ({
  halved: !!s.cluePowers?.halved.includes(player.id),
  doubled: !!s.cluePowers?.doubled.includes(player.id),
  shielded: !!s.cluePowers?.shielded.includes(player.id),
  junior: !!player.junior,
  juniorHalfPenalty: s.settings.juniorHalfPenalty,
})

/** Clear all Daily Double markers across all rounds. */
export const stripDailyDoubles = (rounds: Category[][]): Category[][] =>
  rounds.map((board) =>
    board.map((c) => ({
      title: c.title,
      clues: c.clues.map((q) => ({ ...q, dailyDouble: false })),
    })),
  )

/** Hide 1 Daily Double in round 1 and 2 in Double Jeopardy (rows 2–5, distinct columns). */
export const placeDailyDoubles = (rounds: Category[][]): Category[][] =>
  stripDailyDoubles(rounds).map((copy, rIdx) => {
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
export const testBoard = (): BoardInstallInput => {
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

/**
 * No board at all. Booting into this rather than a dealt board keeps "played"
 * meaning exactly one thing: the host started a game with this category.
 */
export const blankGame = (): GameState => ({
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
  difficulty: 'all',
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

/**
 * Boards come from the local clue bank — instant, offline and free. The
 * hard-coded sample is only a fallback for an empty or unreadable data/clues.
 */
export const newGame = (
  dailyDoubles = true,
  startNow = false,
  difficulty: GameState['difficulty'] = 'all',
): GameState => {
  const dealt = assembleBoard(startNow, difficulty)
  const rounds = dealt?.rounds ?? sampleRounds()
  return {
    ...blankGame(),
    phase: startNow ? 'board' : 'lobby',
    difficulty,
    rounds: dailyDoubles ? placeDailyDoubles(rounds) : rounds,
    boardId: dealt?.id ?? null,
    bankFinal: dealt?.final ?? null,
  }
}

/** Reset session state while preserving roster (reset scores/powers) and host preferences. */
export const resetSession = (s: GameState, overrides: Partial<GameState> = {}): GameState => {
  const settings = { ...s.settings }
  const initScore = startingScore(s.gameMode, settings)
  const players = s.players.map((p) => ({
    ...p,
    score: initScore,
    powerUps: startingPowers(p.junior),
  }))
  return {
    ...blankGame(),
    ...overrides,
    players,
    autoOpenBuzzers: s.autoOpenBuzzers,
    tvSoundOn: s.tvSoundOn,
    teamMode: s.teamMode,
    gameMode: s.gameMode,
    difficulty: s.difficulty,
    settings,
  }
}

/** Clear current buzz winner and open (or close) buzzers with the appropriate countdown timer. */
export const reopenBuzzers = (
  ctx: Pick<HandlerCtx, 'state' | 'setTimer' | 'clearTimer'>,
  opts: ReopenBuzzersOpts = {},
): boolean => {
  const s = ctx.state
  const buzzer = s.buzzer ?? {
    open: false,
    winnerId: null,
    lockedOut: [],
    frozenUntil: {},
    frozenBy: {},
  }
  const now = opts.now ?? Date.now()
  const anyoneLeft =
    (opts.allowEmpty && s.players.length === 0) ||
    s.players.some((p) => !buzzer.lockedOut.includes(p.id))

  buzzer.winnerId = null
  buzzer.winnerBy = null
  buzzer.winnerClientId = null

  if (opts.clearFreezes) {
    buzzer.frozenUntil = {}
    buzzer.frozenBy = {}
  } else if (opts.pruneFreezes) {
    const frozenUntil: Record<string, number> = {}
    const frozenBy: Record<string, string> = {}
    for (const [id, until] of Object.entries(buzzer.frozenUntil ?? {})) {
      if (until > now) {
        frozenUntil[id] = until
        if (buzzer.frozenBy?.[id]) frozenBy[id] = buzzer.frozenBy[id]!
      }
    }
    buzzer.frozenUntil = frozenUntil
    buzzer.frozenBy = frozenBy
  }

  buzzer.open = anyoneLeft
  s.buzzer = buzzer
  if (buzzer.open) {
    const dur =
      (buzzer.lockedOut.length > 0 ? s.settings.buzzStealSec : s.settings.buzzOpenSec) * 1000
    ctx.setTimer(dur, now)
  } else {
    ctx.clearTimer()
  }
  return anyoneLeft
}
