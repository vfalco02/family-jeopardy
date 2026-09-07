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

export type Phase = 'lobby' | 'board' | 'clue' | 'roundEnd' | 'final' | 'done'

export type FinalStage = 'category' | 'wagers' | 'clue' | 'adjudicate' | 'results'

/** Final Jeopardy runs as its own little state machine on top of the game. */
export type FinalRound = {
  stage: FinalStage
  category: string
  prompt: string
  answer: string
  acceptable: string[]
  /** playerId -> wager. Secret until results. */
  wagers: Record<string, number>
  /** playerId -> got it right. Absent means not adjudicated yet. */
  marks: Record<string, boolean>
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

/** What board clients receive: identical, minus the answers. */
export type PublicClue = Omit<Clue, 'answer' | 'acceptable'>

/**
 * The final round leaks in stages: the category is public immediately, the
 * clue only once it is revealed, and the answer and wagers only at results.
 */
export type PublicFinal = Omit<FinalRound, 'prompt' | 'answer' | 'acceptable'> & {
  prompt: string | null
  answer: string | null
}

// bankFinal is omitted, not nulled: it holds the Final Jeopardy answer for the
// board currently in play, and publicView spreads GameState wholesale.
export type PublicState = Omit<GameState, 'rounds' | 'final' | 'bankFinal'> & {
  rounds: { title: string; clues: PublicClue[] }[][]
  final: PublicFinal | null
}

/** Cap on a Final Jeopardy wager. Anyone at or below zero can still bet $1000 —
 *  house rule, so nobody is locked out of the last question. */
export const wagerCap = (score: number) => Math.max(score, 1000)

export const isRoundComplete = (board: { clues: { played: boolean }[] }[]): boolean =>
  board.length > 0 && board.every((c) => c.clues.every((q) => q.played))
