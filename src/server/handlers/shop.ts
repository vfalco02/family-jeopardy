import { nanoid } from 'nanoid'
import type { ClientMsg } from '../../shared/protocol.js'
import {
  drawMysteryCards,
  MAX_HAND_SIZE,
  SHOP_BY_ID,
  startingCoins,
  totalHandCount,
} from '../../shared/shop.js'
import {
  clueAt,
  openClueAt,
  powersEnabledForMode,
  sanitizePowers,
  type ClientRole,
  type HandlerCtx,
} from './context.js'

export const handleShop = (
  ctx: HandlerCtx,
  msg: ClientMsg,
  from: ClientRole,
): boolean | undefined => {
  const s = ctx.state

  switch (msg.t) {
    case 'shop:buy': {
      if (from === 'board') return false
      if (s.phase !== 'board' && s.phase !== 'roundEnd') return false
      if (!powersEnabledForMode(s)) return false
      const player = s.players.find((p) => p.id === msg.playerId)
      if (!player) return false
      const item = SHOP_BY_ID[msg.itemId]
      if (!item) return false
      if (s.gameMode === 'wager' && item.classicOnly) return false

      const coins = player.coins ?? startingCoins(player.junior)
      if (coins < item.cost) return false

      const inv = sanitizePowers(player.powerUps, player.junior)
      if (totalHandCount(inv) >= MAX_HAND_SIZE) return false

      ctx.snapshot()
      player.coins = coins - item.cost

      if (item.id === 'mystery') {
        const drawn = drawMysteryCards(s.gameMode)
        const granted: typeof drawn = []
        for (const card of drawn) {
          if (totalHandCount(inv) < MAX_HAND_SIZE) {
            inv[card] += 1
            granted.push(card)
          } else {
            // Double drop overflow refund!
            player.coins += 150
          }
        }
        player.powerUps = inv
        s.lastMysteryDraw = {
          ...(s.lastMysteryDraw ?? {}),
          [player.id]: { id: nanoid(6), cards: granted },
        }
      } else {
        inv[item.id] += 1
        player.powerUps = inv
      }
      return true
    }

    case 'power:trap': {
      if (from === 'board') return false
      if (s.phase !== 'board' || s.active || s.final) return false
      if (!powersEnabledForMode(s)) return false
      const player = s.players.find((p) => p.id === msg.playerId)
      if (!player) return false
      const inv = sanitizePowers(player.powerUps, player.junior)
      if ((inv[msg.kind] ?? 0) <= 0) return false
      const clue = clueAt(s, { cat: msg.cat, clue: msg.clue })
      if (!clue || clue.played) return false
      // Don't let a player accidentally waste the exact same trap on a square they already trapped with it.
      if (
        s.traps.some(
          (t) =>
            t.round === s.round &&
            t.cat === msg.cat &&
            t.clue === msg.clue &&
            t.byId === player.id &&
            t.kind === msg.kind,
        )
      ) {
        return false
      }
      ctx.snapshot()
      inv[msg.kind] -= 1
      player.powerUps = inv
      // Override any existing trap or hidden board space on this square.
      s.traps = s.traps.filter(
        (t) => !(t.round === s.round && t.cat === msg.cat && t.clue === msg.clue),
      )
      if (clue.hiddenSpace) delete clue.hiddenSpace
      s.traps.push({
        round: s.round,
        cat: msg.cat,
        clue: msg.clue,
        byId: player.id,
        byName: player.name,
        kind: msg.kind,
      })
      return true
    }

    case 'power:hijack': {
      if (from === 'board') return false
      if (s.phase !== 'board' || s.active || s.final || s.pickHijacked) return false
      if (!powersEnabledForMode(s)) return false
      const player = s.players.find((p) => p.id === msg.playerId)
      if (!player) return false
      const inv = sanitizePowers(player.powerUps, player.junior)
      if (inv.hijack <= 0) return false
      const at = { cat: msg.cat, clue: msg.clue }
      const clue = clueAt(s, at)
      if (!clue || clue.played) return false

      ctx.snapshot()
      inv.hijack -= 1
      player.powerUps = inv
      s.pickHijacked = true
      s.cursor = at
      return openClueAt(ctx, at, { pickerOverrideId: player.id, hijackedBy: player })
    }

    default:
      return undefined
  }
}
