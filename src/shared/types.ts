export const VALUES = [200, 400, 600, 800, 1000] as const
export type Value = (typeof VALUES)[number]

/** A single square on the board. `answer`/`acceptable` are host-only. */
export type Clue = {
  value: Value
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

export type Phase = 'lobby' | 'board' | 'clue' | 'final' | 'done'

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
  categories: Category[]
  /** Highlighted square on the TV. Always in range once a board exists. */
  cursor: Cursor
  /** The revealed square, if any. */
  active: Cursor | null
  /** Set when a board came from Claude; null for the built-in sample. */
  boardId: string | null
  final: FinalRound | null
}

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

export type PublicState = Omit<GameState, 'categories' | 'final'> & {
  categories: { title: string; clues: PublicClue[] }[]
  final: PublicFinal | null
}

/** Cap on a Final Jeopardy wager. Anyone at or below zero can still bet $1000 —
 *  house rule, so nobody is locked out of the last question. */
export const wagerCap = (score: number) => Math.max(score, 1000)

export const isBoardComplete = (s: GameState): boolean =>
  s.categories.length > 0 && s.categories.every((c) => c.clues.every((q) => q.played))
