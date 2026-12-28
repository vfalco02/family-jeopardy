import type { ShopItemId } from './shop.js'
import type {
  CatalogEntry,
  CatalogFinal,
  GameDifficulty,
  GameMode,
  GameSettings,
  GameState,
  PowerUpKind,
  PublicState,
  TrapKind,
} from './types.js'

export type ClientMsg =
  | { t: 'hello'; role: 'board' }
  | { t: 'hello'; role: 'host'; pin: string }
  | { t: 'hello'; role: 'player' }
  | { t: 'cursor:move'; dx: number; dy: number }
  | { t: 'cursor:set'; cat: number; clue: number }
  | { t: 'cursor:select' }
  /** Back out of a revealed clue without scoring it. */
  | { t: 'clue:close' }
  /** Open the player buzzers for the active clue. */
  | { t: 'buzz:open' }
  /** Lock the player buzzers without closing the clue. */
  | { t: 'buzz:lock' }
  /** Clear the current buzz without scoring and re-open buzzers. */
  | { t: 'buzz:clear' }
  /** Toggle whether buzzers open automatically when a clue is revealed. */
  | { t: 'buzzer:autoOpen'; enabled: boolean }
  /** A player (or teammate in team mode) buzzes in from their phone. */
  | { t: 'buzz'; playerId: string; by?: string; clientId?: string }
  /** A player or team joins the roster directly from their phone. */
  | { t: 'player:join'; name: string; memberName?: string }
  /** A player phone claims (or releases) a player/team identity so others see who's connected. */
  | { t: 'player:claim'; playerId: string | null; memberName?: string }
  /** Toggle team mode (multiple player phones sharing a team slot & buzzer). */
  | { t: 'game:teamMode'; enabled: boolean }
  /** Switch between Classic Jeopardy and All-Play Wager Mode (lobby only). */
  | { t: 'game:mode'; mode: GameMode }
  /** Switch the category difficulty bucket (all / family / adult / extreme) in the lobby. */
  | { t: 'game:difficulty'; difficulty: GameDifficulty }
  /** Toggle ⭐ Junior tier on a player/team (half miss-penalty + Mischief & extra Boost cards). */
  | { t: 'player:junior'; id: string; junior: boolean }
  /** Play a power-up or sabotage card on the currently open clue. */
  | { t: 'power:use'; playerId: string; kind: PowerUpKind; targetId?: string; shift?: 'up' | 'down' }
  /** Buy a power-up, sabotage, or Mystery Box from the Brawl Coin Shop. */
  | { t: 'shop:buy'; playerId: string; itemId: ShopItemId }
  /** Secretly plant a tiered Board Trap on an unplayed square (overrides any existing trap or hidden space). */
  | { t: 'power:trap'; playerId: string; cat: number; clue: number; kind: TrapKind }
  /** Play 🔀 Hijack Pick on the board screen to open any unplayed square immediately. */
  | { t: 'power:hijack'; playerId: string; cat: number; clue: number }
  /** Host moves (or swaps) a Daily Double or hidden board space between two unplayed squares. */
  | {
      t: 'board:moveSpecial'
      round: number
      kind: 'dailyDouble' | 'hiddenSpace'
      from: { cat: number; clue: number }
      to: { cat: number; clue: number }
    }
  /** Lock in a player/team's bet on the open clue in Wager Mode. */
  | { t: 'wager:bet'; playerId: string; amount: number; by?: string }
  /** Submit a player/team's answer on the open clue in Wager Mode. */
  | { t: 'wager:response'; playerId: string; text: string; by?: string }
  /** Host judges a player/team's Wager Mode response ✓ or ✕. */
  | { t: 'wager:mark'; playerId: string; correct: boolean }
  /** Host advances the Wager Mode clue stage: wager -> clue -> writing -> judge -> results -> board. */
  | { t: 'wager:advance' }
  /** Host assigns which player is answering the Daily Double. */
  | { t: 'dd:player'; playerId: string }
  /** Player or host locks in the Daily Double wager and reveals the clue. */
  | { t: 'dd:wager'; amount: number }
  /** Toggle the buzzer join QR overlay on the TV board. */
  | { t: 'qr:toggle' }
  /** Toggle TV board sound effects from the host phone or board. */
  | { t: 'tv:sound'; enabled: boolean }
  /** Update configurable timer, buzzer, or gameplay settings from the host phone. */
  | { t: 'settings:update'; patch: Partial<GameSettings> }
  | { t: 'award'; playerId: string; correct: boolean }
  /** Nobody got it — close the clue, no score change. */
  | { t: 'pass' }
  | { t: 'player:add'; name: string }
  | { t: 'player:remove'; id: string }
  | { t: 'score:adjust'; id: string; delta: number }
  /** Reset all player scores to $0 while keeping the current board and roster. */
  | { t: 'scores:reset' }
  /** Advance to the next round's board (Jeopardy -> Double Jeopardy). */
  | { t: 'round:next' }
  | { t: 'final:start' }
  | { t: 'final:wager'; playerId: string; amount: number; by?: string }
  | { t: 'final:response'; playerId: string; text: string; by?: string }
  | { t: 'final:mark'; playerId: string; correct: boolean }
  /** Reveal the official Final Jeopardy correct answer on TV before results. */
  | { t: 'final:revealAnswer' }
  /** Reveal/spotlight one player or team's Final Jeopardy response on TV. */
  | { t: 'final:revealPlayer'; playerId: string }
  /** Move the final round to its next stage. */
  | { t: 'final:advance' }
  /** Reset to the pre-game lobby (waiting for host to pick categories & contestants). */
  | { t: 'game:lobby' }
  /** Start the staged board from the lobby so it goes live on the TV. */
  | { t: 'game:start' }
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
  /** Load a dummy board where every clue and answer is "Test" (does not mark bank played). */
  | { t: 'game:test' }
  | { t: 'undo' }

export type ServerMsg =
  | {
      t: 'state'
      role: 'board' | 'player'
      state: PublicState
      canUndo: boolean
      onlineIds: string[]
      onlineMembers: Record<string, string[]>
      serverNow: number
      buildId?: string
    }
  | {
      t: 'state'
      role: 'host'
      state: GameState
      canUndo: boolean
      onlineIds: string[]
      onlineMembers: Record<string, string[]>
      serverNow: number
      buildId?: string
    }
  | { t: 'joined'; playerId: string }
  | { t: 'catalog'; categories: CatalogEntry[]; finals: CatalogFinal[] }
  | { t: 'denied'; reason: string }
  | { t: 'error'; message: string }
