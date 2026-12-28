import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseClientMsg } from './protocolSchema.js'
import {
  computeClassicDelta,
  computeWagerDelta,
  effectiveWager,
  fillTierCategories,
  starsFor,
} from './rules.js'
import { drawMysteryCards, shopItemsForMode } from './shop.js'
import { makeHintPattern, wagerClueCap, wagerSquareCap, type CatalogEntry } from './types.js'

describe('shared rules & helpers', () => {
  it('formats stars and hint patterns cleanly', () => {
    assert.equal(starsFor(1), '★')
    assert.equal(starsFor(5), '★★★★★')
    assert.equal(starsFor(9), '★★★★★')
    assert.equal(makeHintPattern('Home Alone'), '2 words · H _ _ _   A _ _ _ _')
    assert.equal(makeHintPattern('Spider-Man'), '9 letters · S _ _ _ _ _ - _ _ _')
  })

  it('caps wager bets by difficulty, round, bankroll, and House Stake floor', () => {
    assert.equal(wagerSquareCap(1, 0), 500)
    assert.equal(wagerSquareCap(5, 0), 2500)
    assert.equal(wagerSquareCap(1, 1), 1000)
    assert.equal(wagerSquareCap(5, 1), 5000)

    assert.equal(wagerClueCap(10_000, 1, 0), 500)
    assert.equal(wagerClueCap(2000, 5, 0), 2000)
    assert.equal(wagerClueCap(10_000, 5, 1), 5000)
    assert.equal(wagerClueCap(-300, 1, 0), 200)
  })

  it('computes Wager Mode score deltas with power-ups & Junior half-penalty', () => {
    assert.equal(effectiveWager(1000, true), 500)
    assert.equal(
      computeWagerDelta(600, true, {
        halved: false,
        doubled: true,
        shielded: false,
        junior: true,
        juniorHalfPenalty: true,
      }),
      1200,
    )
    assert.equal(
      computeWagerDelta(1000, false, {
        halved: true,
        doubled: false,
        shielded: false,
        junior: false,
        juniorHalfPenalty: true,
      }),
      -500,
    )
    assert.equal(
      computeWagerDelta(400, false, {
        halved: false,
        doubled: false,
        shielded: true,
        junior: true,
        juniorHalfPenalty: true,
      }),
      0,
    )
    assert.equal(
      computeWagerDelta(400, false, {
        halved: false,
        doubled: false,
        shielded: false,
        junior: true,
        juniorHalfPenalty: true,
      }),
      -200,
    )
  })

  it('computes Classic Mode score deltas (Halve cuts payout only, not penalty)', () => {
    assert.equal(
      computeClassicDelta(400, true, {
        halved: true,
        doubled: false,
        shielded: false,
        junior: false,
        juniorHalfPenalty: true,
      }),
      200,
    )
    assert.equal(
      computeClassicDelta(400, false, {
        halved: true,
        doubled: false,
        shielded: false,
        junior: false,
        juniorHalfPenalty: true,
      }),
      -400,
    )
    assert.equal(
      computeClassicDelta(400, false, {
        halved: false,
        doubled: false,
        shielded: false,
        junior: true,
        juniorHalfPenalty: true,
      }),
      -200,
    )
  })

  it('auto-fills categories while preserving chosen picks and avoiding previous auto-fills', () => {
    const entries: CatalogEntry[] = Array.from({ length: 12 }, (_, i) => ({
      title: `Cat ${i + 1}`,
      tier: 1,
      topic: `topic-${i % 6}`,
      level: i < 6 ? 'family' : 'extreme',
      plays: 0,
      freshSets: 2,
      freshClues: 10,
      totalClues: 10,
    }))
    const filled = fillTierCategories(entries, 1, ['Cat 1', 'Cat 2'], ['Cat 3', 'Cat 4', 'Cat 5', 'Cat 6'])
    assert.equal(filled.length, 6)
    assert.deepEqual(filled.slice(0, 2), ['Cat 1', 'Cat 2'])
    for (const avoided of ['Cat 3', 'Cat 4', 'Cat 5', 'Cat 6']) {
      assert.equal(filled.includes(avoided), false)
    }
    const familyOnly = fillTierCategories(entries, 1, [], [], 'family')
    assert.equal(familyOnly.length, 6)
    assert.ok(familyOnly.every((t) => entries.find((e) => e.title === t)!.level === 'family'))
    const extremeOnly = fillTierCategories(entries, 1, [], [], 'extreme')
    assert.equal(extremeOnly.length, 6)
    assert.ok(extremeOnly.every((t) => entries.find((e) => e.title === t)!.level === 'extreme'))
  })

  it('validates ClientMsg payloads with Zod schema', () => {
    assert.deepEqual(parseClientMsg({ t: 'game:start' }), { t: 'game:start' })
    assert.deepEqual(parseClientMsg({ t: 'wager:bet', playerId: 'p1', amount: 500 }), {
      t: 'wager:bet',
      playerId: 'p1',
      amount: 500,
    })
    assert.equal(parseClientMsg({ t: 'wager:bet', playerId: 'p1', amount: 'five hundred' }), null)
    assert.deepEqual(parseClientMsg({ t: 'shop:buy', playerId: 'p1', itemId: 'mystery' }), {
      t: 'shop:buy',
      playerId: 'p1',
      itemId: 'mystery',
    })
    assert.deepEqual(
      parseClientMsg({ t: 'power:trap', playerId: 'p1', cat: 2, clue: 3, kind: 'trapSteal' }),
      {
        t: 'power:trap',
        playerId: 'p1',
        cat: 2,
        clue: 3,
        kind: 'trapSteal',
      },
    )
    assert.deepEqual(parseClientMsg({ t: 'power:hijack', playerId: 'p1', cat: 0, clue: 4 }), {
      t: 'power:hijack',
      playerId: 'p1',
      cat: 0,
      clue: 4,
    })
    assert.equal(parseClientMsg({ t: 'nonexistent:msg' }), null)
    assert.equal(parseClientMsg(null), null)
  })

  it('weights Mystery Box tiers and excludes Classic-only Freeze from Wager Mode', () => {
    assert.equal(shopItemsForMode('wager').some((i) => i.id === 'freeze'), false)
    assert.equal(shopItemsForMode('classic').some((i) => i.id === 'freeze'), true)
    assert.equal(drawMysteryCards('classic', () => 0.1).length, 1) // Low
    assert.equal(drawMysteryCards('classic', () => 0.5).length, 1) // Mid
    assert.equal(drawMysteryCards('classic', () => 0.85).length, 1) // High/Top
    assert.equal(drawMysteryCards('classic', () => 0.98).length, 2) // Double drop!
    // Value Shift multiplier scales both Classic delta and Wager table caps
    assert.equal(
      computeClassicDelta(
        400,
        true,
        { halved: false, doubled: false, shielded: false, junior: false, juniorHalfPenalty: true },
        1.5,
      ),
      600,
    )
    assert.equal(wagerSquareCap(2, 0, 1.5), 1500)
    assert.equal(wagerSquareCap(2, 0, 0.5), 500)
  })
})
