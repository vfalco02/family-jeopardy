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

export type Phase = 'lobby' | 'board' | 'clue' | 'done'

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
}

/** What board clients receive: identical, minus the answers. */
export type PublicClue = Omit<Clue, 'answer' | 'acceptable'>
export type PublicState = Omit<GameState, 'categories'> & {
  categories: { title: string; clues: PublicClue[] }[]
}

export const isBoardComplete = (s: GameState): boolean =>
  s.categories.length > 0 && s.categories.every((c) => c.clues.every((q) => q.played))
