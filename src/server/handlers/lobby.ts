import { nanoid } from 'nanoid'
import type { ClientMsg } from '../../shared/protocol.js'
import {
  HALFTIME_COINS,
  JUNIOR_HALFTIME_COINS,
  JUNIOR_STARTING_COINS,
  LAST_PLACE_BOOST_COINS,
  STARTING_COINS,
  startingCoins,
} from '../../shared/shop.js'
import { startingPowers } from '../../shared/types.js'
import {
  newGame,
  placeDailyDoubles,
  placeHiddenSpaces,
  sanitizeSettings,
  startingScore,
  stripDailyDoubles,
  stripHiddenSpaces,
  testBoard,
  type ClientRole,
  type HandlerCtx,
} from './context.js'

export const handleLobby = (
  ctx: HandlerCtx,
  msg: ClientMsg,
  from: ClientRole,
): boolean | undefined => {
  const s = ctx.state

  switch (msg.t) {
    case 'game:teamMode': {
      if (from !== 'host' || s.phase !== 'lobby') return false
      if (s.teamMode === msg.enabled) return false
      ctx.snapshot()
      s.teamMode = msg.enabled
      return true
    }

    case 'game:mode': {
      if (from !== 'host' || s.phase !== 'lobby') return false
      if (s.gameMode === msg.mode) return false
      ctx.snapshot()
      s.gameMode = msg.mode
      const initScore = startingScore(msg.mode, s.settings)
      for (const p of s.players) p.score = initScore
      if (s.rounds[0]?.length) {
        s.rounds =
          msg.mode === 'classic' && s.settings.dailyDoubles
            ? placeDailyDoubles(s.rounds)
            : stripDailyDoubles(s.rounds)
      }
      return true
    }

    case 'game:difficulty': {
      if (from !== 'host' || s.phase !== 'lobby') return false
      if (s.difficulty === msg.difficulty) return false
      ctx.snapshot()
      s.difficulty = msg.difficulty
      return true
    }

    case 'player:junior': {
      if (from !== 'host') return false
      const player = s.players.find((p) => p.id === msg.id)
      if (!player || !!player.junior === msg.junior) return false
      ctx.snapshot()
      player.junior = msg.junior
      if (s.phase === 'lobby') {
        player.coins = startingCoins(msg.junior)
        player.powerUps = startingPowers(msg.junior)
      } else if (msg.junior) {
        // Grant the Junior coin head-start bonus if enabled mid-game.
        player.coins =
          (player.coins ?? STARTING_COINS) + (JUNIOR_STARTING_COINS - STARTING_COINS)
      }
      return true
    }

    case 'qr:toggle': {
      if (from === 'player') return false
      s.showQr = !s.showQr
      return true
    }

    case 'tv:sound': {
      if (from === 'player') return false
      if (s.tvSoundOn === msg.enabled) return false
      s.tvSoundOn = msg.enabled
      return true
    }

    case 'settings:update': {
      if (from !== 'host') return false
      const prevBankroll = s.settings.startingBankroll
      const prevBoardSpaces = s.settings.boardSpaces
      const next = sanitizeSettings({ ...s.settings, ...msg.patch })
      if (JSON.stringify(next) === JSON.stringify(s.settings)) return false
      s.settings = next
      if (!next.timersEnabled) ctx.clearTimer()
      if (!next.earlyBuzzFreeze && s.buzzer) {
        s.buzzer.frozenUntil = {}
        s.buzzer.frozenBy = {}
      }
      if (s.phase === 'lobby' && s.gameMode === 'wager' && next.startingBankroll !== prevBankroll) {
        for (const p of s.players) p.score = next.startingBankroll
      }
      if (s.phase === 'lobby' && s.rounds[0]?.length && next.boardSpaces !== prevBoardSpaces) {
        s.rounds = next.boardSpaces ? placeHiddenSpaces(s.rounds) : stripHiddenSpaces(s.rounds)
      }
      return true
    }

    case 'player:add': {
      if (from !== 'host') return false
      const name = msg.name.trim().slice(0, 20)
      if (!name || s.players.length >= 8) return false
      ctx.snapshot()
      s.players.push({
        id: nanoid(8),
        name,
        score: startingScore(s.gameMode, s.settings),
        coins: startingCoins(false),
        junior: false,
        powerUps: startingPowers(false),
      })
      return true
    }

    case 'player:remove': {
      if (from !== 'host') return false
      const i = s.players.findIndex((p) => p.id === msg.id)
      if (i < 0) return false
      ctx.snapshot()
      s.players.splice(i, 1)
      if (s.pickerId === msg.id) s.pickerId = null
      if (s.dailyDouble?.playerId === msg.id) s.dailyDouble.playerId = s.players[0]?.id ?? null
      s.lastSkippedIds = s.lastSkippedIds.filter((id) => id !== msg.id)
      s.traps = s.traps.filter((t) => t.byId !== msg.id)
      if (s.lastMysteryDraw) delete s.lastMysteryDraw[msg.id]
      if (s.cluePowers) {
        s.cluePowers.hinted = s.cluePowers.hinted.filter((id) => id !== msg.id)
        s.cluePowers.shielded = s.cluePowers.shielded.filter((id) => id !== msg.id)
        s.cluePowers.doubled = s.cluePowers.doubled.filter((id) => id !== msg.id)
        s.cluePowers.skipped = s.cluePowers.skipped.filter((id) => id !== msg.id)
        s.cluePowers.halved = s.cluePowers.halved.filter((id) => id !== msg.id)
        if (s.cluePowers.freezeOnOpen) delete s.cluePowers.freezeOnOpen[msg.id]
      }
      if (s.wagerClue) {
        delete s.wagerClue.wagers[msg.id]
        s.wagerClue.wagerReady = s.wagerClue.wagerReady.filter((id) => id !== msg.id)
        delete s.wagerClue.responses[msg.id]
        delete s.wagerClue.marks[msg.id]
      }
      if (s.buzzer) {
        s.buzzer.lockedOut = s.buzzer.lockedOut.filter((id) => id !== msg.id)
        if (s.buzzer.frozenUntil) delete s.buzzer.frozenUntil[msg.id]
        if (s.buzzer.frozenBy) delete s.buzzer.frozenBy[msg.id]
        if (s.buzzer.winnerId === msg.id) {
          ctx.reopenBuzzers()
        }
      }
      return true
    }

    case 'score:adjust': {
      if (from !== 'host') return false
      const player = s.players.find((p) => p.id === msg.id)
      if (!player) return false
      ctx.snapshot()
      player.score += msg.delta
      return true
    }

    case 'scores:reset': {
      if (from !== 'host' || s.players.length === 0) return false
      const initScore = startingScore(s.gameMode, s.settings)
      if (s.players.every((p) => p.score === initScore)) return false
      ctx.snapshot()
      for (const p of s.players) p.score = initScore
      return true
    }

    case 'round:next': {
      if (from !== 'host' || s.final || s.round >= s.rounds.length - 1) return false
      ctx.snapshot()
      s.round += 1
      s.cursor = { cat: 0, clue: 0 }
      s.active = null
      s.buzzer = null
      s.dailyDouble = null
      s.wagerClue = null
      s.cluePowers = null
      s.lastSkippedIds = []
      s.pickHijacked = false
      ctx.clearTimer()
      s.showQr = false

      // Halftime coin refill + Last-Place Comeback Boost before Double Jeopardy!
      for (const p of s.players) {
        const refill = p.junior ? JUNIOR_HALFTIME_COINS : HALFTIME_COINS
        p.coins = (p.coins ?? startingCoins(p.junior)) + refill
      }
      if (s.players.length >= 2) {
        const scores = s.players.map((p) => p.score)
        const minScore = Math.min(...scores)
        const maxScore = Math.max(...scores)
        if (minScore < maxScore) {
          const trailing = s.players.filter((p) => p.score === minScore)
          for (const p of trailing) {
            p.coins = (p.coins ?? startingCoins(p.junior)) + LAST_PLACE_BOOST_COINS
          }
          const names = trailing.map((p) => p.name).join(' & ')
          s.boardBanner = {
            id: nanoid(6),
            icon: '🚀',
            text: `COMEBACK BOOST! ${names} +${LAST_PLACE_BOOST_COINS} coins for Double Jeopardy!`,
            tone: 'boost',
          }
        } else {
          s.boardBanner = {
            id: nanoid(6),
            icon: '🪙',
            text: `DOUBLE JEOPARDY! Everyone got halftime coins!`,
            tone: 'boost',
          }
        }
      }

      s.phase = 'board'
      return true
    }

    case 'game:lobby': {
      if (from !== 'host') return false
      ctx.snapshot()
      ctx.resetSession()
      return true
    }

    case 'game:start': {
      if (from !== 'host' || s.phase !== 'lobby' || !s.rounds[0]?.length) return false
      ctx.snapshot()
      const initScore = startingScore(s.gameMode, s.settings)
      for (const p of s.players) {
        p.score = initScore
        p.coins = startingCoins(p.junior)
        p.powerUps = startingPowers(p.junior)
      }
      const hasDD = s.rounds.some((b) => b.some((c) => c.clues.some((q) => q.dailyDouble)))
      if (s.gameMode === 'classic' && s.settings.dailyDoubles && !hasDD) {
        s.rounds = placeDailyDoubles(s.rounds)
      } else if ((s.gameMode === 'wager' || !s.settings.dailyDoubles) && hasDD) {
        s.rounds = stripDailyDoubles(s.rounds)
      }
      const hasSpaces = s.rounds.some((b) => b.some((c) => c.clues.some((q) => q.hiddenSpace)))
      if (s.settings.boardSpaces && !hasSpaces) {
        s.rounds = placeHiddenSpaces(s.rounds)
      } else if (!s.settings.boardSpaces && hasSpaces) {
        s.rounds = stripHiddenSpaces(s.rounds)
      }
      s.round = 0
      s.cursor = { cat: 0, clue: 0 }
      s.active = null
      s.traps = []
      s.boardBanner = null
      s.lastMysteryDraw = {}
      s.pickHijacked = false
      s.showQr = false
      s.phase = 'board'
      return true
    }

    case 'game:new': {
      if (from !== 'host') return false
      ctx.snapshot()
      ctx.resetSession(
        newGame(
          s.settings.dailyDoubles && s.gameMode === 'classic',
          false,
          s.difficulty,
          s.settings.boardSpaces,
        ),
      )
      return true
    }

    case 'game:test': {
      if (from !== 'host') return false
      ctx.installBoard(testBoard(), false)
      return true
    }

    case 'board:moveSpecial': {
      if (from !== 'host' || s.active || s.final) return false
      const board = s.rounds[msg.round]
      if (!board) return false
      if (msg.from.cat === msg.to.cat && msg.from.clue === msg.to.clue) return false
      const src = board[msg.from.cat]?.clues[msg.from.clue]
      const dst = board[msg.to.cat]?.clues[msg.to.clue]
      if (!src || !dst || src.played || dst.played) return false

      const hasTrapAt = (at: { cat: number; clue: number }) =>
        s.traps.some((t) => t.round === msg.round && t.cat === at.cat && t.clue === at.clue)

      if (msg.kind === 'dailyDouble') {
        if (!src.dailyDouble || dst.dailyDouble) return false
        ctx.snapshot()
        src.dailyDouble = false
        dst.dailyDouble = true
        // Keep Daily Doubles and hidden spaces from colliding: swap any hidden space onto src.
        if (dst.hiddenSpace && !hasTrapAt(msg.from)) {
          src.hiddenSpace = dst.hiddenSpace
          delete dst.hiddenSpace
        }
        return true
      }

      // Moving a hidden board space: don't overwrite a player-planted trap.
      if (!src.hiddenSpace || hasTrapAt(msg.to)) return false
      ctx.snapshot()
      const movingSpace = src.hiddenSpace
      delete src.hiddenSpace
      if (dst.hiddenSpace) {
        src.hiddenSpace = dst.hiddenSpace
      } else if (dst.dailyDouble) {
        dst.dailyDouble = false
        src.dailyDouble = true
      }
      dst.hiddenSpace = movingSpace
      return true
    }

    default:
      return undefined
  }
}
