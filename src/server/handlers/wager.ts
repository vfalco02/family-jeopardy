import type { ClientMsg } from '../../shared/protocol.js'
import { computeWagerDelta } from '../../shared/rules.js'
import { wagerClueCap, wagerClueMin, type WagerClueStage } from '../../shared/types.js'
import { clamp, scoringModsFor, type ClientRole, type HandlerCtx } from './context.js'

const WAGER_STAGES: WagerClueStage[] = ['wager', 'clue', 'writing', 'judge', 'results']

export const handleWager = (
  ctx: HandlerCtx,
  msg: ClientMsg,
  from: ClientRole,
): boolean | undefined => {
  const s = ctx.state

  switch (msg.t) {
    case 'wager:bet': {
      if (from === 'board' || !s.wagerClue || s.wagerClue.stage !== 'wager') return false
      const player = s.players.find((p) => p.id === msg.playerId)
      if (!player || !Number.isFinite(msg.amount)) return false
      if (s.cluePowers?.skipped.includes(player.id)) return false
      const mult = s.cluePowers?.valueMultiplier ?? 1
      const amount = clamp(
        Math.round(msg.amount),
        wagerClueMin(player.score, s.wagerClue.difficulty, s.round, mult),
        wagerClueCap(player.score, s.wagerClue.difficulty, s.round, mult),
      )
      const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
      const alreadyReady = s.wagerClue.wagerReady.includes(player.id)
      if (
        alreadyReady &&
        s.wagerClue.wagers[player.id] === amount &&
        (!by || s.wagerClue.wagerBy?.[player.id] === by)
      ) {
        return false
      }
      if (from === 'host') ctx.snapshot()
      s.wagerClue.wagers[player.id] = amount
      if (!alreadyReady) s.wagerClue.wagerReady.push(player.id)
      s.wagerClue.wagerBy = s.wagerClue.wagerBy ?? {}
      if (by) s.wagerClue.wagerBy[player.id] = by
      else delete s.wagerClue.wagerBy[player.id]
      return true
    }

    case 'wager:response': {
      if (from === 'board' || !s.wagerClue || s.wagerClue.stage !== 'writing') return false
      if (from === 'player' && s.timerEndsAt !== null && Date.now() > s.timerEndsAt + 1500) {
        return false
      }
      if (!s.players.some((p) => p.id === msg.playerId)) return false
      if (s.cluePowers?.skipped.includes(msg.playerId)) return false
      const text = msg.text.trim().slice(0, 120)
      if (!text) return false
      const by = s.teamMode ? msg.by?.trim().slice(0, 20) || '' : ''
      if (
        s.wagerClue.responses[msg.playerId] === text &&
        (!by || s.wagerClue.responseBy?.[msg.playerId] === by)
      ) {
        return false
      }
      s.wagerClue.responses[msg.playerId] = text
      s.wagerClue.responseBy = s.wagerClue.responseBy ?? {}
      if (by) s.wagerClue.responseBy[msg.playerId] = by
      else delete s.wagerClue.responseBy[msg.playerId]
      return true
    }

    case 'wager:mark': {
      if (from !== 'host' || !s.wagerClue || s.wagerClue.stage !== 'judge') return false
      if (!s.players.some((p) => p.id === msg.playerId)) return false
      if (s.cluePowers?.skipped.includes(msg.playerId)) return false
      ctx.snapshot()
      s.wagerClue.marks[msg.playerId] = msg.correct
      return true
    }

    case 'wager:advance': {
      if (from !== 'host' || !s.active || !s.wagerClue) return false
      ctx.snapshot()
      if (s.wagerClue.stage === 'results') {
        const correctIds = Object.entries(s.wagerClue.marks)
          .filter(([, ok]) => ok)
          .map(([id]) => id)
        ctx.closeActive(correctIds)
        return true
      }
      const next = WAGER_STAGES[WAGER_STAGES.indexOf(s.wagerClue.stage) + 1]
      if (!next) return false
      const mult = s.cluePowers?.valueMultiplier ?? 1
      if (next === 'clue') {
        // Ensure every non-skipped player has at least the minimum bet locked in.
        for (const p of s.players) {
          if (s.cluePowers?.skipped.includes(p.id)) continue
          if (!(p.id in s.wagerClue.wagers)) {
            s.wagerClue.wagers[p.id] = wagerClueMin(p.score, s.wagerClue.difficulty, s.round, mult)
          }
        }
        ctx.clearTimer()
      } else if (next === 'writing') {
        ctx.setTimer(s.settings.wagerAnswerSec * 1000)
      } else if (next === 'judge') {
        ctx.clearTimer()
      } else if (next === 'results') {
        const deltas: Record<string, number> = {}
        for (const p of s.players) {
          if (s.cluePowers?.skipped.includes(p.id)) {
            deltas[p.id] = 0
            continue
          }
          const rawWager =
            s.wagerClue.wagers[p.id] ??
            wagerClueMin(p.score, s.wagerClue.difficulty, s.round, mult)
          const delta = computeWagerDelta(rawWager, s.wagerClue.marks[p.id], scoringModsFor(s, p))
          p.score += delta
          deltas[p.id] = delta
        }
        s.wagerClue.deltas = deltas
        s.answerRevealed = true
        ctx.clearTimer()
      }
      s.wagerClue.stage = next
      return true
    }

    default:
      return undefined
  }
}
