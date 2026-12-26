/** Row values per round. Double Jeopardy doubles them, as it should. */
export const ROUND_VALUES: number[][] = [
  [200, 400, 600, 800, 1000],
  [400, 800, 1200, 1600, 2000],
]

export const ROUND_NAMES = ['Jeopardy', 'Double Jeopardy']

/** A single square on the board. `answer`/`acceptable` are host-only. */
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
}

export type Category = {
  title: string
  clues: Clue[]
}

export type Player = {
  id: string
  name: string
  score: number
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

/** What board clients receive: identical, minus the answers and hidden Daily Double flags. */
export type PublicClue = Omit<Clue, 'answer' | 'acceptable' | 'dailyDouble'>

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

// bankFinal is omitted, not nulled: it holds the Final Jeopardy answer for the
// board currently in play, and publicView spreads GameState wholesale.
export type PublicState = Omit<GameState, 'rounds' | 'final' | 'bankFinal'> & {
  rounds: { title: string; clues: PublicClue[] }[][]
  final: PublicFinal | null
  /** Populated only when the host reveals the answer on TV after nobody got it. */
  revealedAnswer: string | null
}

/** Cap on a Final Jeopardy wager. Anyone at or below zero can still bet $1000 —
 *  house rule, so nobody is locked out of the last question. */
export const wagerCap = (score: number) => Math.max(score, 1000)

/** Cap on a Daily Double wager: max of player's score or the round's top clue value. */
export const dailyDoubleCap = (score: number, round: number) =>
  Math.max(score, round === 0 ? 1000 : 2000)

export const isRoundComplete = (board: { clues: { played: boolean }[] }[]): boolean =>
  board.length > 0 && board.every((c) => c.clues.every((q) => q.played))
