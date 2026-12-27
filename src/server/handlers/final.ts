import type { ClientMsg } from '../../shared/protocol.js'
import { wagerCap } from '../../shared/types.js'
import { sampleFinal } from '../sampleBoard.js'
import { clamp, FINAL_STAGES, type ClientRole, type HandlerCtx } from './context.js'

export const handleFinal = (
  ctx: HandlerCtx,
  msg: ClientMsg,
  from: ClientRole,
): boolean | undefined => {
  const s = ctx.state

  switch (msg.t) {
    case 'final:start': {
      if (from !== 'host' || s.final || s.players.length === 0) return false
      ctx.snapshot()
      s.final = {
        ...(s.bankFinal ?? sampleFinal()),
        stage: 'category',
        wagers: {},
        wagerReady: [],
        wagerBy: {},
        responses: {},
        responseBy: {},
        marks: {},
        answerRevealed: false,
        revealedIds: [],
        spotlightId: null,
      }
      for (const p of s.players) s.final.wagers[p.id] = 0
      s.active = null
      s.buzzer = null
      s.dailyDouble = null
      ctx.clearTimer()
      s.showQr = false
      s.phase = 'final'
      return true
    }

    case 'final:wager': {
      if (from === 'board' || !s.final || s.final.stage !== 'wagers') return false
      const player = s.players.find((p) => p.id === msg.playerId)
      if (!player || !Number.isFinite(msg.amount)) return false
      const amount = clamp(Math.round(msg.amount), 0, wagerCap(player.score))
      const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
      const alreadyReady = s.final.wagerReady.includes(player.id)
      if (
        alreadyReady &&
        s.final.wagers[player.id] === amount &&
        (!by || s.final.wagerBy?.[player.id] === by)
      ) {
        return false
      }
      if (from === 'host') ctx.snapshot()
      s.final.wagers[player.id] = amount
      if (!alreadyReady) s.final.wagerReady.push(player.id)
      s.final.wagerBy = s.final.wagerBy ?? {}
      if (by) s.final.wagerBy[player.id] = by
      else delete s.final.wagerBy[player.id]
      return true
    }

    case 'final:response': {
      if (from === 'board' || !s.final || s.final.stage !== 'writing') return false
      if (from === 'player' && s.timerEndsAt !== null && Date.now() > s.timerEndsAt + 1500) {
        return false
      }
      if (!s.players.some((p) => p.id === msg.playerId)) return false
      const text = msg.text.trim().slice(0, 120)
      if (!text) return false
      const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
      if (
        s.final.responses[msg.playerId] === text &&
        (!by || s.final.responseBy?.[msg.playerId] === by)
      ) {
        return false
      }
      s.final.responses[msg.playerId] = text
      s.final.responseBy = s.final.responseBy ?? {}
      if (by) s.final.responseBy[msg.playerId] = by
      else delete s.final.responseBy[msg.playerId]
      return true
    }

    case 'final:mark': {
      if (from !== 'host' || !s.final || s.final.stage !== 'adjudicate') return false
      if (!s.players.some((p) => p.id === msg.playerId)) return false
      ctx.snapshot()
      s.final.marks[msg.playerId] = msg.correct
      return true
    }

    case 'final:revealAnswer': {
      if (from !== 'host' || !s.final || s.final.stage !== 'adjudicate') return false
      if (s.final.answerRevealed) return false
      ctx.snapshot()
      s.final.answerRevealed = true
      return true
    }

    case 'final:revealPlayer': {
      if (from !== 'host' || !s.final || s.final.stage !== 'adjudicate') return false
      if (!s.players.some((p) => p.id === msg.playerId)) return false
      const revealed = s.final.revealedIds ?? []
      if (revealed.includes(msg.playerId) && s.final.spotlightId === msg.playerId) return false
      ctx.snapshot()
      if (!revealed.includes(msg.playerId)) {
        s.final.revealedIds = [...revealed, msg.playerId]
      }
      s.final.spotlightId = msg.playerId
      return true
    }

    case 'final:advance': {
      if (from !== 'host' || !s.final) return false
      const next = FINAL_STAGES[FINAL_STAGES.indexOf(s.final.stage) + 1]
      if (!next) return false
      ctx.snapshot()
      // Timer only starts once the host finishes reading the clue and opens answer entry.
      if (next === 'writing') {
        ctx.setTimer(s.settings.finalSec * 1000)
      } else {
        ctx.clearTimer()
      }
      if (next === 'results') {
        for (const p of s.players) {
          const mark = s.final.marks[p.id]
          if (mark === undefined) continue
          p.score += mark ? (s.final.wagers[p.id] ?? 0) : -(s.final.wagers[p.id] ?? 0)
        }
        s.final.answerRevealed = true
        s.final.spotlightId = null
        s.phase = 'done'
      }
      s.final.stage = next
      return true
    }

    default:
      return undefined
  }
}
