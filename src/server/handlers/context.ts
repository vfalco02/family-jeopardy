import { nanoid } from 'nanoid'
import type { ScoringModifiers } from '../../shared/rules.js'
import {
  ALL_POWER_KINDS,
  drawMysteryCards,
  HAZARD_FREEZE_MS,
  HAZARD_TAX_CASH,
  MAX_HAND_SIZE,
  SHOP_BY_ID,
  startingCoins,
  totalHandCount,
} from '../../shared/shop.js'
import type { Category, Cursor, HiddenSpaceKind, Player } from '../../shared/types.js'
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
  closeActive(correctPlayerIds?: string[]): void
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
  boardSpaces:
    typeof input?.boardSpaces === 'boolean' ? input.boardSpaces : DEFAULT_SETTINGS.boardSpaces,
})

export const blankCluePowers = (): CluePowers => ({
  hinted: [],
  shielded: [],
  doubled: [],
  skipped: [],
  halved: [],
  freezeOnOpen: {},
  valueMultiplier: 1,
  swapped: false,
  lastEvent: null,
})

export const sanitizePowers = (input?: Partial<PowerInventory>, junior?: boolean): PowerInventory => {
  const base = startingPowers(junior)
  if (!input) return base
  const out = { ...base }
  for (const k of ALL_POWER_KINDS) {
    out[k] = Number.isFinite(input[k]) ? clamp(Math.round(input[k]!), 0, 9) : base[k]
  }
  return out
}

export const powersEnabledForMode = (s: GameState): boolean =>
  s.gameMode === 'wager' || s.settings.classicPowerUps

export const stripHiddenSpaces = (rounds: Category[][]): Category[][] =>
  rounds.map((board) =>
    board.map((c) => ({
      title: c.title,
      clues: c.clues.map(({ hiddenSpace: _drop, ...q }) => q),
    })),
  )

const HIDDEN_SPACE_POOL: HiddenSpaceKind[] = ['coins', 'freeCard', 'tax', 'sticky', 'robinHood']

/** Secretly place 5 hidden bonus/hazard spaces per round on non-Daily-Double squares. */
export const placeHiddenSpaces = (rounds: Category[][]): Category[][] =>
  stripHiddenSpaces(rounds).map((board) => {
    const coords: Cursor[] = []
    board.forEach((cat, cIdx) => {
      cat.clues.forEach((q, qIdx) => {
        if (!q.dailyDouble) coords.push({ cat: cIdx, clue: qIdx })
      })
    })
    coords.sort(() => Math.random() - 0.5)
    HIDDEN_SPACE_POOL.forEach((kind, i) => {
      const at = coords[i]
      if (!at) return
      const clue = board[at.cat]?.clues[at.clue]
      if (clue) clue.hiddenSpace = kind
    })
    return board
  })

/** Open a board square (used by both cursor:select and 🔀 Hijack Pick), firing any traps or hidden spaces. */
export const openClueAt = (
  ctx: HandlerCtx,
  at: Cursor,
  opts?: { pickerOverrideId?: string; hijackedBy?: Player },
): boolean => {
  const s = ctx.state
  const clue = clueAt(s, at)
  if (!clue || clue.played) return false

  s.active = { ...at }
  s.answerRevealed = false
  s.showQr = false
  s.phase = 'clue'
  s.cluePowers = blankCluePowers()

  const pickerId = opts?.pickerOverrideId ?? s.pickerId ?? s.players[0]?.id ?? null
  const picker = pickerId ? s.players.find((p) => p.id === pickerId) ?? null : null
  const banners: { icon: string; text: string; tone: 'boost' | 'mischief' }[] = []

  if (opts?.hijackedBy) {
    banners.push({
      icon: '🔀',
      text: `${opts.hijackedBy.name} HIJACKED the pick!`,
      tone: 'mischief',
    })
  }

  // 1. Check for a secret player-planted Board Trap on this square (triggers on opponents only).
  const trapIdx = s.traps.findIndex(
    (t) => t.round === s.round && t.cat === at.cat && t.clue === at.clue,
  )
  if (trapIdx >= 0) {
    const trap = s.traps.splice(trapIdx, 1)[0]!
    if (picker && trap.byId !== picker.id) {
      const owner = s.players.find((p) => p.id === trap.byId)
      if (trap.kind === 'trapFreeze') {
        if (!s.cluePowers.skipped.includes(picker.id)) s.cluePowers.skipped.push(picker.id)
        banners.push({
          icon: '🪤',
          text: `FREEZE TRAP! ${trap.byName} froze out ${picker.name} for this clue!`,
          tone: 'mischief',
        })
      } else if (trap.kind === 'trapSteal') {
        const steal = picker.score > 0 ? Math.round(picker.score * 0.25) : 0
        picker.score -= steal
        if (owner) owner.score += steal
        banners.push({
          icon: '🏴‍☠️',
          text:
            steal > 0
              ? `HEIST TRAP! ${trap.byName} stole 25% ($${steal.toLocaleString()}) from ${picker.name}!`
              : `HEIST TRAP! ${trap.byName}'s 25% trap sprung on ${picker.name} (empty pockets)!`,
          tone: 'mischief',
        })
      } else {
        const loss = picker.score > 0 ? Math.round(picker.score * 0.5) : 0
        picker.score -= loss
        banners.push({
          icon: '💥',
          text:
            loss > 0
              ? `WIPEOUT TRAP! ${picker.name} hit ${trap.byName}'s trap and lost 50% (-$${loss.toLocaleString()})!`
              : `WIPEOUT TRAP! ${picker.name} hit ${trap.byName}'s 50% trap with $0 to lose!`,
          tone: 'mischief',
        })
      }
    }
  }

  // 2. Check for a secret 🎁/⚠️ Hidden Board Space (if enabled).
  if (s.settings.boardSpaces && clue.hiddenSpace && picker) {
    const kind = clue.hiddenSpace
    delete clue.hiddenSpace
    if (kind === 'coins') {
      picker.coins = (picker.coins ?? startingCoins(picker.junior)) + 250
      banners.push({
        icon: '🪙',
        text: `BONUS STASH! ${picker.name} found +250 coins!`,
        tone: 'boost',
      })
    } else if (kind === 'freeCard') {
      const inv = sanitizePowers(picker.powerUps, picker.junior)
      if (totalHandCount(inv) < MAX_HAND_SIZE) {
        const [card] = drawMysteryCards(s.gameMode)
        if (card) {
          inv[card] += 1
          picker.powerUps = inv
          const meta = SHOP_BY_ID[card]
          banners.push({
            icon: '🎁',
            text: `BONUS TILE! ${picker.name} scored ${meta.icon} ${meta.name}!`,
            tone: 'boost',
          })
        }
      } else {
        picker.coins = (picker.coins ?? startingCoins(picker.junior)) + 250
        banners.push({
          icon: '🪙',
          text: `BONUS TILE! Hand full — ${picker.name} gets +250 coins!`,
          tone: 'boost',
        })
      }
    } else if (kind === 'tax') {
      picker.score -= HAZARD_TAX_CASH
      banners.push({
        icon: '💸',
        text: `TAX HAZARD! ${picker.name} stepped on a -$${HAZARD_TAX_CASH} trap!`,
        tone: 'mischief',
      })
    } else if (kind === 'sticky') {
      if (s.gameMode === 'wager') {
        if (!s.cluePowers.halved.includes(picker.id)) s.cluePowers.halved.push(picker.id)
        banners.push({
          icon: '✂️',
          text: `HAZARD TILE! ${picker.name}'s wager is cut in HALF!`,
          tone: 'mischief',
        })
      } else {
        s.cluePowers.freezeOnOpen = {
          ...(s.cluePowers.freezeOnOpen ?? {}),
          [picker.id]: HAZARD_FREEZE_MS,
        }
        banners.push({
          icon: '❄️',
          text: `STICKY BUZZER! ${picker.name} is frozen for 2.5s!`,
          tone: 'mischief',
        })
      }
    } else if (kind === 'robinHood') {
      const others = s.players.filter((p) => p.id !== picker.id)
      const pool = others.length > 0 ? others : [picker]
      const minScore = Math.min(...pool.map((p) => p.score))
      const beneficiary = pool.find((p) => p.score === minScore)!
      beneficiary.coins = (beneficiary.coins ?? startingCoins(beneficiary.junior)) + 200
      banners.push({
        icon: '🏹',
        text: `ROBIN HOOD! ${picker.name} gifted +200 coins to ${beneficiary.name}!`,
        tone: 'mischief',
      })
    }
  }

  if (banners.length > 0) {
    const primary = banners[banners.length - 1]!
    s.boardBanner = { id: nanoid(6), ...primary }
  }

  if (s.gameMode === 'wager') {
    s.dailyDouble = null
    s.buzzer = null
    ctx.clearTimer()
    s.wagerClue = {
      stage: 'wager',
      difficulty: at.clue + 1,
      wagers: {},
      wagerReady: [],
      wagerBy: {},
      responses: {},
      responseBy: {},
      marks: {},
    }
  } else if (
    clue.dailyDouble &&
    s.players.length > 0 &&
    !(picker && s.cluePowers.skipped.includes(picker.id))
  ) {
    s.wagerClue = null
    s.dailyDouble = {
      stage: 'wager',
      playerId: picker?.id ?? s.players[0]!.id,
      wager: 0,
    }
    s.buzzer = null
    ctx.clearTimer()
  } else {
    s.wagerClue = null
    s.dailyDouble = null
    const now = Date.now()
    const initialFreezes: Record<string, number> = {}
    if (s.autoOpenBuzzers && s.cluePowers.freezeOnOpen) {
      for (const [id, ms] of Object.entries(s.cluePowers.freezeOnOpen)) {
        if (ms > 0) initialFreezes[id] = now + ms
      }
      s.cluePowers.freezeOnOpen = {}
    }
    s.buzzer = {
      open: s.autoOpenBuzzers,
      winnerId: null,
      lockedOut: [...s.cluePowers.skipped],
      frozenUntil: initialFreezes,
      frozenBy: {},
    }
    if (s.autoOpenBuzzers) {
      ctx.setTimer(s.settings.buzzOpenSec * 1000, now)
    } else {
      ctx.clearTimer()
    }
  }
  return true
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
  traps: [],
  boardBanner: null,
  lastMysteryDraw: {},
  pickHijacked: false,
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
  boardSpaces = true,
): GameState => {
  const dealt = assembleBoard(startNow, difficulty)
  let rounds = dealt?.rounds ?? sampleRounds()
  if (dailyDoubles) rounds = placeDailyDoubles(rounds)
  if (boardSpaces) rounds = placeHiddenSpaces(rounds)
  return {
    ...blankGame(),
    phase: startNow ? 'board' : 'lobby',
    difficulty,
    rounds,
    boardId: dealt?.id ?? null,
    bankFinal: dealt?.final ?? null,
  }
}

/** Reset session state while preserving roster (reset scores/coins/powers) and host preferences. */
export const resetSession = (s: GameState, overrides: Partial<GameState> = {}): GameState => {
  const settings = { ...s.settings }
  const initScore = startingScore(s.gameMode, settings)
  const players = s.players.map((p) => ({
    ...p,
    score: initScore,
    coins: startingCoins(p.junior),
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
  // Apply any queued ❄️ Freeze 3s / 💣 Trap / ❄️ Sticky buzzer freezes the instant buzzers open!
  if (buzzer.open && s.cluePowers?.freezeOnOpen) {
    const pending = s.cluePowers.freezeOnOpen
    const nextFrozen = { ...(buzzer.frozenUntil ?? {}) }
    for (const [id, ms] of Object.entries(pending)) {
      if (ms > 0) nextFrozen[id] = Math.max(nextFrozen[id] ?? 0, now + ms)
    }
    buzzer.frozenUntil = nextFrozen
    s.cluePowers.freezeOnOpen = {}
  }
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
