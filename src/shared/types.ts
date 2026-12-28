/** Row values per round. Double Jeopardy doubles them, as it should. */
export const ROUND_VALUES: number[][] = [
  [200, 400, 600, 800, 1000],
  [400, 800, 1200, 1600, 2000],
]

export const ROUND_NAMES = ['Jeopardy', 'Double Jeopardy']

/** Hidden bonus or hazard secretly placed behind an unplayed board square. */
export type HiddenSpaceKind = 'coins' | 'freeCard' | 'tax' | 'sticky' | 'robinHood'

/** A single square on the board. `answer`/`acceptable`/`hiddenSpace` are host/server-only. */
export type Clue = {
  value: number
  /** Shown on the TV. Phrased as a statement, Jeopardy-style. */
  prompt: string
  /** The response. Never sent to board clients. */
  answer: string
  /** Alternate phrasings the host should accept. Never sent to board clients. */
  acceptable: string[]
  played: boolean
  /** Hidden from publicView; revealed only when selected. */
  dailyDouble?: boolean
  /** Hidden bonus or sabotage space; stripped from publicView until triggered. */
  hiddenSpace?: HiddenSpaceKind
}

export type Category = {
  title: string
  clues: Clue[]
}

export type GameMode = 'classic' | 'wager'

/** Audience/difficulty bucket for categories and Final Jeopardy clues. */
export type CategoryLevel = 'family' | 'adult' | 'extreme'

/** Host-selected game difficulty filter ('all' mixes every bucket). */
export type GameDifficulty = 'all' | CategoryLevel

export type TrapKind = 'trapFreeze' | 'trapSteal' | 'trapHalve'

export type PowerUpKind =
  | 'hint'
  | 'freeze'
  | 'valueShift'
  | 'shield'
  | 'swap'
  | 'halve'
  | 'double'
  | TrapKind
  | 'hijack'
  | 'skip'

export type PowerInventory = Record<PowerUpKind, number>

/** Shop replaces fixed starter cards — players start with empty hands and buy with 🪙 Brawl Coins. */
export const STANDARD_POWERS: PowerInventory = {
  hint: 0,
  freeze: 0,
  valueShift: 0,
  shield: 0,
  swap: 0,
  halve: 0,
  double: 0,
  trapFreeze: 0,
  trapSteal: 0,
  trapHalve: 0,
  hijack: 0,
  skip: 0,
}

export const JUNIOR_POWERS: PowerInventory = { ...STANDARD_POWERS }

export const startingPowers = (_junior?: boolean): PowerInventory => ({ ...STANDARD_POWERS })

export type Player = {
  id: string
  name: string
  score: number
  /** 🪙 Brawl Coins spent in the Power-Up Shop (separate from Jeopardy score). */
  coins?: number
  /** ⭐ Junior players get half miss-penalty + extra starter & per-clue Brawl Coins. */
  junior?: boolean
  /** Power-up & sabotage cards currently held in this player's hand. */
  powerUps?: PowerInventory
}

/** A player-planted secret trap sitting on an unplayed square of a round. */
export type BoardTrap = {
  round: number
  cat: number
  clue: number
  byId: string
  byName: string
  kind: TrapKind
}

/** Public announcement banner on the TV (power-up, trap, hidden space, hijack, halftime boost). */
export type GameBanner = {
  id: string
  icon: string
  text: string
  tone: 'boost' | 'mischief'
}

export type PowerEvent = {
  id: string
  kind: PowerUpKind
  byId: string
  byName: string
  targetId?: string
  targetName?: string
  detail?: string
}

export type CluePowers = {
  /** Player/team IDs who unlocked a private 💡 Hint on this clue. */
  hinted: string[]
  /** Player/team IDs protected by 🛡️ Shield (lose $0 on wrong answer). */
  shielded: string[]
  /** Player/team IDs boosted by 🔥 2× Double (2× payout on correct answer). */
  doubled: string[]
  /** Player/team IDs forced to sit out this clue by 🧊 Sit Out. */
  skipped: string[]
  /** Player/team IDs whose wager/payout on this clue is cut in half by ✂️ Halve. */
  halved: string[]
  /** Player/team IDs frozen for 3s when buzzers open (from ❄️ Freeze, 💣 Trap, or ❄️ Sticky space). */
  freezeOnOpen?: Record<string, number>
  /** Clue value multiplier set by 📊 Value Shift (0.5, 1, or 1.5). */
  valueMultiplier?: number
  /** True once 🔄 Swap Clue has already swapped this square (max 1 per clue). */
  swapped?: boolean
  /** Latest power-up event for animated TV sticker + sound effect. */
  lastEvent: PowerEvent | null
}

export type WagerClueStage = 'wager' | 'clue' | 'writing' | 'judge' | 'results'

export type WagerClueState = {
  stage: WagerClueStage
  /** Difficulty 1–5 of the open square (shown as ★–★★★★★ before wagering). */
  difficulty: number
  /** playerId -> wager amount (secret until judge/results). */
  wagers: Record<string, number>
  /** Player IDs who have locked in a wager. */
  wagerReady: string[]
  /** In team mode, playerId -> teammate name who last locked in the wager. */
  wagerBy?: Record<string, string>
  /** playerId -> submitted response (secret until judge/results). */
  responses: Record<string, string>
  /** In team mode, playerId -> teammate name who last submitted the response. */
  responseBy?: Record<string, string>
  /** playerId -> got it right. Absent means not judged yet. */
  marks: Record<string, boolean>
  /** Net score change per player computed when entering results. */
  deltas?: Record<string, number>
}

export type Cursor = { cat: number; clue: number }

/** Duration (ms) a player or team is frozen by default when buzzing before buzzers open. */
export const EARLY_BUZZ_FREEZE_MS = 1000

/** Configurable game settings (persisted in session, editable from /host). */
export type GameSettings = {
  /** Master switch for all countdown timers (buzz-in, steal, answer, Final Jeopardy). */
  timersEnabled: boolean
  /** Seconds to buzz in after buzzers open. */
  buzzOpenSec: number
  /** Seconds to steal after a wrong answer. */
  buzzStealSec: number
  /** Seconds to answer after buzzing in. */
  buzzAnswerSec: number
  /** Seconds to write a Final Jeopardy response. */
  finalSec: number
  /** Whether buzzing before buzzers open triggers a freeze penalty. */
  earlyBuzzFreeze: boolean
  /** Early-buzz freeze penalty duration in milliseconds. */
  freezeMs: number
  /** Whether Daily Doubles are placed on newly built/dealt boards. */
  dailyDoubles: boolean
  /** Starting bankroll in Wager Mode (default $2,000). */
  startingBankroll: number
  /** Seconds to write an answer per clue in Wager Mode (default 20s). */
  wagerAnswerSec: number
  /** Whether ⭐ Junior players only lose 50% on wrong answers. */
  juniorHalfPenalty: boolean
  /** Whether Boost & Mischief power-up cards & Shop are enabled in Classic Mode. */
  classicPowerUps: boolean
  /** Whether secret bonus & hazard spaces are hidden behind board squares. */
  boardSpaces: boolean
}

export const DEFAULT_SETTINGS: GameSettings = {
  timersEnabled: true,
  buzzOpenSec: 30,
  buzzStealSec: 10,
  buzzAnswerSec: 8,
  finalSec: 30,
  earlyBuzzFreeze: true,
  freezeMs: EARLY_BUZZ_FREEZE_MS,
  dailyDoubles: true,
  startingBankroll: 2000,
  wagerAnswerSec: 20,
  juniorHalfPenalty: true,
  classicPowerUps: true,
  boardSpaces: true,
}

export type BuzzerState = {
  /** Whether players can currently buzz in. */
  open: boolean
  /** Player or team who buzzed in first and holds the floor, or null. */
  winnerId: string | null
  /** In team mode, the teammate name who pressed the buzzer, or null. */
  winnerBy?: string | null
  /** Opaque per-tab client ID that won the buzz, so teammates see "TEAM'S IN" vs "YOU'RE IN". */
  winnerClientId?: string | null
  /** Players or teams who already missed this clue and cannot buzz again until the next clue. */
  lockedOut: string[]
  /** Player/team ID -> server epoch ms until which they are frozen for buzzing early. */
  frozenUntil?: Record<string, number>
  /** In team mode, player/team ID -> teammate name who triggered the freeze. */
  frozenBy?: Record<string, string>
}

export type DailyDoubleState = {
  stage: 'wager' | 'clue'
  playerId: string | null
  wager: number
}

export type Phase = 'lobby' | 'board' | 'clue' | 'roundEnd' | 'final' | 'done'

export type FinalStage = 'category' | 'wagers' | 'clue' | 'writing' | 'adjudicate' | 'results'

/** Final Jeopardy runs as its own little state machine on top of the game. */
export type FinalRound = {
  stage: FinalStage
  category: string
  prompt: string
  answer: string
  acceptable: string[]
  /** playerId -> wager. Secret until revealed or results. */
  wagers: Record<string, number>
  /** Player IDs who have locked in a wager. */
  wagerReady: string[]
  /** In team mode, playerId -> teammate name who last locked in the wager. */
  wagerBy?: Record<string, string>
  /** playerId -> typed Final Jeopardy response. Secret until revealed or results. */
  responses: Record<string, string>
  /** In team mode, playerId -> teammate name who last submitted the response. */
  responseBy?: Record<string, string>
  /** playerId -> got it right. Absent means not adjudicated yet. */
  marks: Record<string, boolean>
  /** True once the host reveals the official correct answer on TV before final results. */
  answerRevealed?: boolean
  /** Player/team IDs whose responses have been revealed on TV during adjudicate, in order. */
  revealedIds?: string[]
  /** Currently spotlighted player/team ID on TV during one-by-one reveal. */
  spotlightId?: string | null
}

export type GameState = {
  phase: Phase
  players: Player[]
  /** One board per round: [Jeopardy, Double Jeopardy]. */
  rounds: Category[][]
  /** Index into `rounds`. */
  round: number
  /** Highlighted square on the TV, within the active round's board. */
  cursor: Cursor
  /** The revealed square, if any. */
  active: Cursor | null
  /** True after "Nobody got it" reveals the answer on the TV, before returning to the board. */
  answerRevealed: boolean
  /** Live buzzer state while a clue is open; null otherwise. */
  buzzer: BuzzerState | null
  /** Active Daily Double state when a Daily Double square is open; null otherwise. */
  dailyDouble: DailyDoubleState | null
  /** When true, buzzers open immediately on clue reveal instead of waiting for the host. */
  autoOpenBuzzers: boolean
  /** Player who currently has board control (last correct answer), or null. */
  pickerId: string | null
  /** Epoch ms when the current countdown bar expires (buzz answer or Final Jeopardy), or null. */
  timerEndsAt: number | null
  /** Total duration in ms of the active countdown bar, for progress calculation. */
  timerDurationMs: number | null
  /** Whether the TV board is showing the player buzzer QR overlay. */
  showQr: boolean
  /** Whether TV board sound effects are enabled (controlled from /host or /board). */
  tvSoundOn: boolean
  /** When true, contestants are teams and multiple player phones can share a team buzzer. */
  teamMode: boolean
  /** Classic Jeopardy buzzers vs All-Play Bankroll Wager Mode. */
  gameMode: GameMode
  /** Selected category difficulty bucket for dealing & auto-filling boards. */
  difficulty: GameDifficulty
  /** Active Wager Mode clue state machine when a square is open in Wager Mode; null otherwise. */
  wagerClue: WagerClueState | null
  /** Active power-ups / mischief effects on the currently open clue; null when no clue is open. */
  cluePowers: CluePowers | null
  /** Players who were forced to sit out on the previous clue (prevents back-to-back targeting). */
  lastSkippedIds: string[]
  /** Secret player-planted board traps (withheld from TV & opponents in publicView). */
  traps: BoardTrap[]
  /** Latest TV-wide banner event (board trap sprung, hidden space, hijack, halftime comeback boost). */
  boardBanner: GameBanner | null
  /** Last Mystery Box draw per player so their phone can celebrate what they won. */
  lastMysteryDraw?: Record<string, { id: string; cards: PowerUpKind[] }>
  /** True if the current pick was already hijacked (prevents hijack chains). */
  pickHijacked?: boolean
  /** Configurable timer, buzzer, and gameplay rules. */
  settings: GameSettings
  /** Set when a board came from Claude; null for the built-in sample. */
  boardId: string | null
  final: FinalRound | null
  /** Claude is writing a board right now. */
  generating: string | null
  /** Why the last generation failed, for the host to read. */
  genError: string | null
  /** Pre-generated boards on disk that haven't been played. */
  savedBoards: number
  /** The Final Jeopardy clue dealt with this board, if it came with one. */
  bankFinal: { category: string; prompt: string; answer: string; acceptable: string[] } | null
}

export const activeBoard = <T extends { rounds: unknown[][]; round: number }>(s: T) =>
  (s.rounds[s.round] ?? []) as T['rounds'][number]

/** What board clients receive: identical, minus the answers, Daily Double flags, and hidden spaces. */
export type PublicClue = Omit<Clue, 'answer' | 'acceptable' | 'dailyDouble' | 'hiddenSpace'>

/**
 * The final round leaks in stages: the category is public immediately, the
 * clue only once it is revealed, and the answer and wagers only at results.
 */
export type PublicFinal = Omit<FinalRound, 'prompt' | 'answer' | 'acceptable'> & {
  prompt: string | null
  answer: string | null
  /** Player IDs who have submitted a response (without leaking what they wrote). */
  responseReady: string[]
}

export type PublicWagerClue = Omit<WagerClueState, 'wagers' | 'responses' | 'marks'> & {
  wagers: Record<string, number>
  responses: Record<string, string>
  responseReady: string[]
  marks: Record<string, boolean>
}

// bankFinal, traps, and lastMysteryDraw are omitted from publicView so secrets never leak.
export type PublicState = Omit<
  GameState,
  'rounds' | 'final' | 'bankFinal' | 'wagerClue' | 'traps' | 'lastMysteryDraw'
> & {
  rounds: { title: string; clues: PublicClue[] }[][]
  final: PublicFinal | null
  wagerClue: PublicWagerClue | null
  /** Populated only when the host reveals the answer on TV after nobody got it (or Wager Mode results). */
  revealedAnswer: string | null
  /** Private Wheel-of-Fortune hint pattern sent ONLY to a phone whose player/team used 💡 Hint on this clue. */
  myHint?: string | null
  /** Coordinates & trap types planted by THIS player/team in the active round (private to owner). */
  myTraps?: (Cursor & { kind: TrapKind })[]
  /** Latest Mystery Box cards won by THIS player/team (private to buyer). */
  myMystery?: { id: string; cards: PowerUpKind[] } | null
}

/** Cap on a Final Jeopardy wager. Anyone at or below zero can still bet $1000 —
 *  house rule, so nobody is locked out of the last question. */
export const wagerCap = (score: number) => Math.max(score, 1000)

/** Max table bet for a Wager Mode square: $500–$2,500 in Round 1, $1,000–$5,000 in Round 2 (scaled by Value Shift). */
export const wagerSquareCap = (difficulty: number, round: number, multiplier = 1) =>
  Math.max(200, Math.round(Math.max(1, Math.min(5, Math.round(difficulty))) * (round === 0 ? 500 : 1000) * multiplier))

/** Cap on a Wager Mode clue bet: min of player's bankroll (with $200 House Stake floor) and the square's difficulty cap. */
export const wagerClueCap = (score: number, difficulty = 5, round = 0, multiplier = 1) =>
  Math.min(Math.max(score, 200), wagerSquareCap(difficulty, round, multiplier))

/** Minimum bet in Wager Mode ($100) so the leader can't turtle at $0. */
export const wagerClueMin = (score: number, difficulty = 5, round = 0, multiplier = 1) =>
  Math.min(100, wagerClueCap(score, difficulty, round, multiplier))

/** Build a Wheel-of-Fortune style hint pattern from any answer string (never reveals the full answer). */
export const makeHintPattern = (answer: string): string => {
  const words = answer.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  const maskWord = (w: string) => {
    let revealedFirst = false
    return [...w]
      .map((ch) => {
        if (/[A-Za-z0-9]/.test(ch)) {
          if (!revealedFirst) {
            revealedFirst = true
            return ch.toUpperCase()
          }
          return '_'
        }
        return ch
      })
      .join(' ')
  }
  const masked = words.map(maskWord).join('   ')
  const letterCount = [...answer].filter((ch) => /[A-Za-z0-9]/.test(ch)).length
  const prefix = words.length === 1 ? `${letterCount} letters` : `${words.length} words`
  return `${prefix} · ${masked}`
}

/** Cap on a Daily Double wager: max of player's score or the round's top clue value. */
export const dailyDoubleCap = (score: number, round: number) =>
  Math.max(score, round === 0 ? 1000 : 2000)

export const isRoundComplete = (board: { clues: { played: boolean }[] }[]): boolean =>
  board.length > 0 && board.every((c) => c.clues.every((q) => q.played))

/**
 * What the host page shows in the category picker: enough to choose from,
 * without shipping hundreds of clues to the phone on every refresh.
 */
export type CatalogEntry = {
  title: string
  tier: 1 | 2
  topic: string
  level: CategoryLevel
  plays: number
  /** Complete unplayed 5-clue game sets (difficulties 1–5) left in this category. */
  freshSets: number
  /** Unplayed clues left in this category. */
  freshClues: number
  /** Total clues in this category. */
  totalClues: number
}

export type CatalogFinal = { answer: string; category: string; level: CategoryLevel; plays: number }
