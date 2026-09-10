import type { CatalogEntry, CatalogFinal } from '../server/bank.js'
import type { GameState, PublicState } from './types.js'

export type ClientMsg =
  | { t: 'hello'; role: 'board' }
  | { t: 'hello'; role: 'host'; pin: string }
  | { t: 'cursor:move'; dx: number; dy: number }
  | { t: 'cursor:set'; cat: number; clue: number }
  | { t: 'cursor:select' }
  /** Back out of a revealed clue without scoring it. */
  | { t: 'clue:close' }
  | { t: 'award'; playerId: string; correct: boolean }
  /** Nobody got it — close the clue, no score change. */
  | { t: 'pass' }
  | { t: 'player:add'; name: string }
  | { t: 'player:remove'; id: string }
  | { t: 'score:adjust'; id: string; delta: number }
  /** Advance to the next round's board (Jeopardy -> Double Jeopardy). */
  | { t: 'round:next' }
  | { t: 'final:start' }
  | { t: 'final:wager'; playerId: string; amount: number }
  | { t: 'final:mark'; playerId: string; correct: boolean }
  /** Move the final round to its next stage. */
  | { t: 'final:advance' }
  | { t: 'game:new' }
  /** Fetch the bank catalog for the host's category picker. */
  | { t: 'catalog:get' }
  /** Start a game from categories the host chose. */
  | { t: 'game:build'; round1: string[]; round2: string[]; finalAnswer: string | null }
  /** Clear every "played" mark in the bank. */
  | { t: 'bank:reset' }
  /** Ask Claude for a fresh two-round board. */
  | { t: 'game:generate'; topics: string }
  /** Play the newest board sitting in data/boards/. */
  | { t: 'game:useSaved' }
  | { t: 'undo' }

export type ServerMsg =
  | { t: 'state'; role: 'board'; state: PublicState; canUndo: boolean }
  | { t: 'state'; role: 'host'; state: GameState; canUndo: boolean }
  | { t: 'catalog'; categories: CatalogEntry[]; finals: CatalogFinal[] }
  | { t: 'denied'; reason: string }
  | { t: 'error'; message: string }
