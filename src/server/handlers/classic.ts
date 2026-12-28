import type { ClientMsg } from '../../shared/protocol.js'
import { computeClassicDelta } from '../../shared/rules.js'
import { activeBoard, dailyDoubleCap } from '../../shared/types.js'
import {
  clamp,
  clueAt,
  openClueAt,
  scoringModsFor,
  type ClientRole,
  type HandlerCtx,
} from './context.js'

export const handleClassic = (
  ctx: HandlerCtx,
  msg: ClientMsg,
  from: ClientRole,
): boolean | undefined => {
  const s = ctx.state

  switch (msg.t) {
    case 'cursor:move': {
      if (from === 'player' || s.phase !== 'board') return false
      const board = activeBoard(s)
      if (s.active || s.final || board.length === 0) return false
      const cols = board.length
      const rows = board[0]!.clues.length
      const cat = clamp(s.cursor.cat + msg.dx, 0, cols - 1)
      const clue = clamp(s.cursor.clue + msg.dy, 0, rows - 1)
      if (cat === s.cursor.cat && clue === s.cursor.clue) return false
      s.cursor = { cat, clue }
      return true
    }

    case 'cursor:set': {
      if (from === 'player' || s.phase !== 'board') return false
      if (s.active || s.final) return false
      if (!clueAt(s, { cat: msg.cat, clue: msg.clue })) return false
      s.cursor = { cat: msg.cat, clue: msg.clue }
      return true
    }

    case 'cursor:select': {
      if (from === 'player' || s.phase !== 'board') return false
      if (s.active || s.final) return false
      const clue = clueAt(s, s.cursor)
      if (!clue || clue.played) return false
      ctx.snapshot()
      return openClueAt(ctx, s.cursor)
    }

    case 'clue:close': {
      if (from === 'player') return false
      if (!s.active) return false
      ctx.snapshot()
      // If the answer was already revealed on the TV, closing finishes the clue
      // instead of putting an already-spoiled clue back on the board.
      if (s.answerRevealed || s.wagerClue?.stage === 'results') {
        const correctIds =
          s.wagerClue?.stage === 'results'
            ? Object.entries(s.wagerClue.marks)
                .filter(([, ok]) => ok)
                .map(([id]) => id)
            : []
        ctx.closeActive(correctIds)
      } else {
        s.active = null
        s.answerRevealed = false
        s.buzzer = null
        s.dailyDouble = null
        s.wagerClue = null
        s.cluePowers = null
        s.pickHijacked = false
        ctx.clearTimer()
        s.phase = 'board'
      }
      return true
    }

    case 'dd:player': {
      if (from !== 'host' || !s.dailyDouble || s.dailyDouble.stage !== 'wager') return false
      if (!s.players.some((p) => p.id === msg.playerId)) return false
      if (s.dailyDouble.playerId === msg.playerId) return false
      s.dailyDouble.playerId = msg.playerId
      return true
    }

    case 'dd:wager': {
      if (from === 'board' || !s.dailyDouble || s.dailyDouble.stage !== 'wager') return false
      const player = s.players.find((p) => p.id === s.dailyDouble!.playerId)
      if (!player || !Number.isFinite(msg.amount)) return false
      ctx.snapshot()
      const cap = dailyDoubleCap(player.score, s.round)
      s.dailyDouble.wager = clamp(Math.round(msg.amount), 0, cap)
      s.dailyDouble.stage = 'clue'
      return true
    }

    case 'buzz:open': {
      if (from === 'player' || !s.active || s.answerRevealed || s.dailyDouble) return false
      const lockedOut = s.buzzer?.lockedOut ?? []
      const anyoneLeft =
        s.players.length === 0 || s.players.some((p) => !lockedOut.includes(p.id))
      if (!anyoneLeft) return false
      ctx.reopenBuzzers({ pruneFreezes: true, allowEmpty: true })
      return true
    }

    case 'buzz:lock': {
      if (from !== 'host' || !s.active || !s.buzzer || !s.buzzer.open) return false
      s.buzzer.open = false
      ctx.clearTimer()
      return true
    }

    case 'buzz:clear': {
      if (from !== 'host' || !s.active || !s.buzzer || !s.buzzer.winnerId) return false
      ctx.reopenBuzzers({ clearFreezes: true, allowEmpty: true })
      return true
    }

    case 'buzzer:autoOpen': {
      if (from !== 'host') return false
      if (s.autoOpenBuzzers === msg.enabled) return false
      s.autoOpenBuzzers = msg.enabled
      return true
    }

    case 'buzz': {
      if (from !== 'player' || !s.active || s.answerRevealed || !s.buzzer || s.buzzer.winnerId) {
        return false
      }
      if (!s.players.some((p) => p.id === msg.playerId)) return false
      if (s.buzzer.lockedOut.includes(msg.playerId)) return false

      const now = Date.now()
      // If the buzz-in window timer already expired, lock buzzers and ignore late taps.
      if (s.timerEndsAt !== null && now >= s.timerEndsAt) {
        if (s.buzzer.open) {
          s.buzzer.open = false
          return true
        }
        return false
      }

      const frozenUntil = s.buzzer.frozenUntil?.[msg.playerId] ?? 0
      // Blocked while frozen (from ❄️ Freeze 3s, 💣 Trap, ❄️ Sticky, or early-buzz penalty).
      if (now < frozenUntil) {
        if (!s.settings.earlyBuzzFreeze) return false
        s.buzzer.frozenUntil = {
          ...(s.buzzer.frozenUntil ?? {}),
          [msg.playerId]: Math.max(frozenUntil, now + s.settings.freezeMs),
        }
        if (s.teamMode) {
          const by = msg.by?.trim().slice(0, 20)
          s.buzzer.frozenBy = { ...(s.buzzer.frozenBy ?? {}) }
          if (by) s.buzzer.frozenBy[msg.playerId] = by
          else delete s.buzzer.frozenBy[msg.playerId]
        }
        return true
      }

      // Buzzing before the host opens buzzers applies the early-buzz freeze when enabled.
      if (!s.buzzer.open) {
        if (!s.settings.earlyBuzzFreeze) return false
        s.buzzer.frozenUntil = {
          ...(s.buzzer.frozenUntil ?? {}),
          [msg.playerId]: now + s.settings.freezeMs,
        }
        if (s.teamMode) {
          const by = msg.by?.trim().slice(0, 20)
          s.buzzer.frozenBy = { ...(s.buzzer.frozenBy ?? {}) }
          if (by) s.buzzer.frozenBy[msg.playerId] = by
          else delete s.buzzer.frozenBy[msg.playerId]
        }
        return true
      }

      s.buzzer.winnerId = msg.playerId
      s.buzzer.winnerBy = s.teamMode ? msg.by?.trim().slice(0, 20) || null : null
      s.buzzer.winnerClientId = msg.clientId?.trim().slice(0, 40) || null
      s.buzzer.open = false
      ctx.setTimer(s.settings.buzzAnswerSec * 1000, now)
      return true
    }

    case 'award': {
      if (from !== 'host' || !s.active || s.answerRevealed || s.wagerClue) return false
      if (s.dailyDouble?.stage === 'wager') return false
      const player = s.players.find((p) => p.id === msg.playerId)
      const clue = clueAt(s, s.active)
      if (!player || !clue) return false
      ctx.snapshot()
      const base = s.dailyDouble ? s.dailyDouble.wager : clue.value
      const mult = s.dailyDouble ? 1 : (s.cluePowers?.valueMultiplier ?? 1)
      player.score += computeClassicDelta(base, msg.correct, scoringModsFor(s, player), mult)
      if (msg.correct) {
        s.pickerId = msg.playerId
        ctx.closeActive([msg.playerId])
      } else if (s.dailyDouble) {
        // No steals on a Daily Double — reveal the answer on the TV.
        s.answerRevealed = true
        ctx.clearTimer()
      } else if (s.buzzer) {
        // A wrong answer leaves the clue open so someone else can steal it,
        // locking out the player who missed and re-opening buzzers for others.
        if (!s.buzzer.lockedOut.includes(msg.playerId)) {
          s.buzzer.lockedOut.push(msg.playerId)
        }
        ctx.reopenBuzzers({ clearFreezes: true })
      }
      return true
    }

    case 'pass': {
      if (from !== 'host' || !s.active) return false
      ctx.snapshot()
      // First tap reveals the answer on the TV; second tap returns to the board.
      if (!s.answerRevealed) {
        s.answerRevealed = true
        s.buzzer = null
        ctx.clearTimer()
      } else {
        ctx.closeActive()
      }
      return true
    }

    default:
      return undefined
  }
}
