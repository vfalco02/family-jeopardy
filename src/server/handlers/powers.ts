import { nanoid } from 'nanoid'
import type { ClientMsg } from '../../shared/protocol.js'
import { FREEZE_POWER_MS, isTrapKind } from '../../shared/shop.js'
import { activeBoard, wagerClueCap, wagerClueMin } from '../../shared/types.js'
import { drawReplacementClue } from '../bank.js'
import {
  clamp,
  clueAt,
  powersEnabledForMode,
  sanitizePowers,
  type ClientRole,
  type HandlerCtx,
} from './context.js'

export const handlePowers = (
  ctx: HandlerCtx,
  msg: ClientMsg,
  from: ClientRole,
): boolean | undefined => {
  if (msg.t !== 'power:use') return undefined

  const s = ctx.state
  if (from === 'board') return false
  if (!s.active || s.answerRevealed || !s.cluePowers) return false
  if (!powersEnabledForMode(s)) return false
  if (s.wagerClue && (s.wagerClue.stage === 'judge' || s.wagerClue.stage === 'results')) return false
  // Board-level cards use power:trap and power:hijack instead.
  if (isTrapKind(msg.kind) || msg.kind === 'hijack') return false

  const player = s.players.find((p) => p.id === msg.playerId)
  if (!player) return false
  if (s.cluePowers.skipped.includes(player.id)) return false
  const powers = sanitizePowers(player.powerUps, player.junior)
  if ((powers[msg.kind] ?? 0) <= 0) return false

  const isWager = !!s.wagerClue
  const isPreClue = isWager
    ? s.wagerClue!.stage === 'wager'
    : s.dailyDouble?.stage === 'wager'
  const isPostClue = isWager
    ? s.wagerClue!.stage === 'clue' || s.wagerClue!.stage === 'writing'
    : s.dailyDouble
      ? s.dailyDouble.stage === 'clue'
      : true
  const buzzWon = !isWager && !s.dailyDouble && !!s.buzzer?.winnerId
  let target: { id: string; name: string } | undefined
  let detail: string | undefined

  if (msg.kind === 'hint') {
    if (!isPostClue) return false
    if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
    if (s.cluePowers.hinted.includes(player.id)) return false
    if (s.buzzer?.lockedOut.includes(player.id)) return false
  } else if (msg.kind === 'shield') {
    if (!isPostClue) return false
    if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
    if (s.cluePowers.shielded.includes(player.id)) return false
    if (s.buzzer?.lockedOut.includes(player.id)) return false
  } else if (msg.kind === 'double') {
    if ((isWager || s.dailyDouble) && !isPreClue) return false
    if (buzzWon) return false
    if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
    if (s.cluePowers.doubled.includes(player.id)) return false
    if (s.buzzer?.lockedOut.includes(player.id)) return false
  } else if (msg.kind === 'freeze') {
    // Classic Mode 3s buzzer freeze: pre-buzz only, opponent target, not already frozen/skipped.
    if (isWager || s.dailyDouble || buzzWon) return false
    if (!msg.targetId || msg.targetId === player.id) return false
    if (s.cluePowers.skipped.includes(msg.targetId)) return false
    if (s.cluePowers.freezeOnOpen?.[msg.targetId]) return false
    const found = s.players.find((p) => p.id === msg.targetId)
    if (!found) return false
    target = found
  } else if (msg.kind === 'valueShift') {
    if (isWager && !isPreClue) return false
    if (s.dailyDouble || buzzWon) return false
    if ((s.cluePowers.valueMultiplier ?? 1) !== 1) return false
    detail = msg.shift === 'down' ? '-50%' : '+50%'
  } else if (msg.kind === 'swap') {
    // Swap the open clue for a fresh unplayed clue from the same category & difficulty (max 1/clue).
    if (s.cluePowers.swapped || s.dailyDouble || buzzWon) return false
    if (isWager && !isPostClue) return false
    const board = activeBoard(s)
    const cat = board[s.active.cat]
    const clue = clueAt(s, s.active)
    if (!cat || !clue) return false
    const usedOnBoard = s.rounds.flatMap((r) => r.flatMap((c) => c.clues.map((q) => q.answer)))
    const replacement = drawReplacementClue(cat.title, s.active.clue + 1, usedOnBoard)
    if (!replacement) return false

    ctx.snapshot()
    powers.swap -= 1
    player.powerUps = powers
    clue.prompt = replacement.prompt
    clue.answer = replacement.answer
    clue.acceptable = replacement.acceptable
    s.cluePowers.swapped = true
    if (s.wagerClue) {
      s.wagerClue.responses = {}
      s.wagerClue.responseBy = {}
      s.wagerClue.marks = {}
    }
    s.cluePowers.lastEvent = {
      id: nanoid(6),
      kind: 'swap',
      byId: player.id,
      byName: player.name,
    }
    return true
  } else if (msg.kind === 'skip') {
    if (isWager && !isPreClue) return false
    if (buzzWon) return false
    if (!msg.targetId || msg.targetId === player.id) return false
    if (s.dailyDouble?.playerId === msg.targetId) return false
    if (s.cluePowers.skipped.includes(msg.targetId)) return false
    if (s.lastSkippedIds.includes(msg.targetId)) return false
    const found = s.players.find((p) => p.id === msg.targetId)
    if (!found) return false
    target = found
  } else if (msg.kind === 'halve') {
    if ((isWager || s.dailyDouble) && !isPostClue) return false
    if (!msg.targetId || msg.targetId === player.id) return false
    if (s.cluePowers.halved.includes(msg.targetId) || s.cluePowers.skipped.includes(msg.targetId)) {
      return false
    }
    const found = s.players.find((p) => p.id === msg.targetId)
    if (!found) return false
    target = found
  }

  ctx.snapshot()
  powers[msg.kind] -= 1
  player.powerUps = powers

  if (msg.kind === 'hint') {
    s.cluePowers.hinted.push(player.id)
  } else if (msg.kind === 'shield') {
    s.cluePowers.shielded.push(player.id)
  } else if (msg.kind === 'double') {
    s.cluePowers.doubled.push(player.id)
  } else if (msg.kind === 'freeze' && target) {
    if (s.buzzer?.open) {
      const now = Date.now()
      s.buzzer.frozenUntil = {
        ...(s.buzzer.frozenUntil ?? {}),
        [target.id]: Math.max(s.buzzer.frozenUntil?.[target.id] ?? 0, now + FREEZE_POWER_MS),
      }
    } else {
      s.cluePowers.freezeOnOpen = {
        ...(s.cluePowers.freezeOnOpen ?? {}),
        [target.id]: FREEZE_POWER_MS,
      }
    }
  } else if (msg.kind === 'valueShift') {
    const mult = msg.shift === 'down' ? 0.5 : 1.5
    s.cluePowers.valueMultiplier = mult
    // In Wager Mode, re-clamp any already-locked bets to the newly shifted table cap.
    if (s.wagerClue) {
      for (const p of s.players) {
        if (p.id in s.wagerClue.wagers) {
          s.wagerClue.wagers[p.id] = clamp(
            s.wagerClue.wagers[p.id]!,
            wagerClueMin(p.score, s.wagerClue.difficulty, s.round, mult),
            wagerClueCap(p.score, s.wagerClue.difficulty, s.round, mult),
          )
        }
      }
    }
  } else if (msg.kind === 'skip' && target) {
    s.cluePowers.skipped.push(target.id)
    if (s.wagerClue) {
      delete s.wagerClue.wagers[target.id]
      s.wagerClue.wagerReady = s.wagerClue.wagerReady.filter((id) => id !== target!.id)
      delete s.wagerClue.responses[target.id]
      delete s.wagerClue.marks[target.id]
    }
    if (s.buzzer) {
      if (!s.buzzer.lockedOut.includes(target.id)) s.buzzer.lockedOut.push(target.id)
      if (s.buzzer.winnerId === target.id) {
        ctx.reopenBuzzers()
      }
    }
  } else if (msg.kind === 'halve' && target) {
    s.cluePowers.halved.push(target.id)
  }

  s.cluePowers.lastEvent = {
    id: nanoid(6),
    kind: msg.kind,
    byId: player.id,
    byName: player.name,
    ...(target ? { targetId: target.id, targetName: target.name } : {}),
    ...(detail ? { detail } : {}),
  }
  return true
}
