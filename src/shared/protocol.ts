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
  | { t: 'game:new' }
  | { t: 'undo' }

export type ServerMsg =
  | { t: 'state'; role: 'board'; state: PublicState; canUndo: boolean }
  | { t: 'state'; role: 'host'; state: GameState; canUndo: boolean }
  | { t: 'denied'; reason: string }
  | { t: 'error'; message: string }
