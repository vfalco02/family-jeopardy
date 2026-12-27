import { nanoid } from 'nanoid'
import type { ClientMsg } from '../../shared/protocol.js'
import { sanitizePowers, type ClientRole, type HandlerCtx } from './context.js'

export const handlePowers = (
  ctx: HandlerCtx,
  msg: ClientMsg,
  from: ClientRole,
): boolean | undefined => {
  if (msg.t !== 'power:use') return undefined

  const s = ctx.state
  if (from === 'board') return false
  if (!s.active || s.answerRevealed || !s.cluePowers) return false
  if (s.gameMode === 'classic' && !s.settings.classicPowerUps) return false
  if (s.wagerClue && (s.wagerClue.stage === 'judge' || s.wagerClue.stage === 'results')) return false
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

  if (msg.kind === 'hint') {
    // Post-clue only: needs the clue visible.
    if (!isPostClue) return false
    if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
    if (s.cluePowers.hinted.includes(player.id)) return false
    if (s.buzzer?.lockedOut.includes(player.id)) return false
  } else if (msg.kind === 'shield') {
    // Post-clue only in Wager Mode / Daily Double (emergency save once you see the clue).
    if (!isPostClue) return false
    if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
    if (s.cluePowers.shielded.includes(player.id)) return false
    if (s.buzzer?.lockedOut.includes(player.id)) return false
  } else if (msg.kind === 'double') {
    // Pre-clue gamble in Wager Mode / Daily Double; pre-buzz in Classic Mode.
    if ((isWager || s.dailyDouble) && !isPreClue) return false
    if (buzzWon) return false
    if (s.dailyDouble && s.dailyDouble.playerId !== player.id) return false
    if (s.cluePowers.doubled.includes(player.id)) return false
    if (s.buzzer?.lockedOut.includes(player.id)) return false
  } else if (msg.kind === 'skip') {
    // Pre-clue only in Wager Mode (freeze before betting/writing); pre-buzz in Classic Mode.
    if (isWager && !isPreClue) return false
    if (buzzWon) return false
    if (!msg.targetId || msg.targetId === player.id) return false
    // Don't freeze the sole Daily Double player out of their own Daily Double.
    if (s.dailyDouble?.playerId === msg.targetId) return false
    if (s.cluePowers.skipped.includes(msg.targetId)) return false
    if (s.lastSkippedIds.includes(msg.targetId)) return false
    const found = s.players.find((p) => p.id === msg.targetId)
    if (!found) return false
    target = found
  } else if (msg.kind === 'halve') {
    // Post-clue only in Wager Mode / Daily Double (after bets are locked so target can't dodge by raising).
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
  }
  return true
}
