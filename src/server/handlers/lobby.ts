import { nanoid } from 'nanoid'
import type { ClientMsg } from '../../shared/protocol.js'
import {
  JUNIOR_POWERS,
  STANDARD_POWERS,
  startingPowers,
  type PowerUpKind,
} from '../../shared/types.js'
import {
  clamp,
  newGame,
  placeDailyDoubles,
  sanitizePowers,
  sanitizeSettings,
  startingScore,
  stripDailyDoubles,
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
        player.powerUps = startingPowers(msg.junior)
      } else {
        const cur = sanitizePowers(player.powerUps, !msg.junior)
        const kinds: PowerUpKind[] = ['hint', 'shield', 'double', 'skip', 'halve']
        for (const k of kinds) {
          if (msg.junior) {
            cur[k] = clamp(cur[k] + (JUNIOR_POWERS[k] - STANDARD_POWERS[k]), 0, 9)
          } else {
            cur[k] = Math.min(cur[k], STANDARD_POWERS[k])
          }
        }
        player.powerUps = cur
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
      if (s.cluePowers) {
        s.cluePowers.hinted = s.cluePowers.hinted.filter((id) => id !== msg.id)
        s.cluePowers.shielded = s.cluePowers.shielded.filter((id) => id !== msg.id)
        s.cluePowers.doubled = s.cluePowers.doubled.filter((id) => id !== msg.id)
        s.cluePowers.skipped = s.cluePowers.skipped.filter((id) => id !== msg.id)
        s.cluePowers.halved = s.cluePowers.halved.filter((id) => id !== msg.id)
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
      ctx.clearTimer()
      s.showQr = false
      for (const p of s.players) p.powerUps = startingPowers(p.junior)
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
        p.powerUps = startingPowers(p.junior)
      }
      const hasDD = s.rounds.some((b) => b.some((c) => c.clues.some((q) => q.dailyDouble)))
      if (s.gameMode === 'classic' && s.settings.dailyDoubles && !hasDD) {
        s.rounds = placeDailyDoubles(s.rounds)
      } else if ((s.gameMode === 'wager' || !s.settings.dailyDoubles) && hasDD) {
        s.rounds = stripDailyDoubles(s.rounds)
      }
      s.round = 0
      s.cursor = { cat: 0, clue: 0 }
      s.active = null
      s.showQr = false
      s.phase = 'board'
      return true
    }

    case 'game:new': {
      if (from !== 'host') return false
      ctx.snapshot()
      ctx.resetSession(
        newGame(s.settings.dailyDoubles && s.gameMode === 'classic', false, s.difficulty),
      )
      return true
    }

    case 'game:test': {
      if (from !== 'host') return false
      ctx.installBoard(testBoard(), false)
      return true
    }

    default:
      return undefined
  }
}
