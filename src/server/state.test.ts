import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Game, publicView } from './state.js'

const setupPlayers = (g: Game, names: string[]) => {
  for (const name of names) {
    assert.equal(g.apply({ t: 'player:add', name }, 'host'), true)
  }
  return g.state.players
}

describe('Game state machine', () => {
  it('stages boards in lobby, hides clues from TV/players, and launches on game:start', () => {
    const g = new Game()
    setupPlayers(g, ['Dad', 'Kid'])

    assert.equal(g.apply({ t: 'game:test' }, 'host'), true)
    assert.equal(g.state.phase, 'lobby')
    assert.equal(g.state.rounds[0]!.length, 6)
    assert.equal(publicView(g.state, null).rounds[0]!.length, 0)
    assert.equal(g.apply({ t: 'cursor:select' }, 'board'), false)

    assert.equal(g.apply({ t: 'game:mode', mode: 'wager' }, 'host'), true)
    assert.equal(g.state.players[0]!.score, 2000)

    assert.equal(g.apply({ t: 'game:start' }, 'host'), true)
    assert.equal(g.state.phase, 'board')
    assert.equal(publicView(g.state, null).rounds[0]!.length, 6)
    assert.equal(g.apply({ t: 'game:mode', mode: 'classic' }, 'host'), false)
  })

  it('runs Classic Mode buzzers, early-buzz freeze, steals, and undo', () => {
    const g = new Game()
    const [dad, mom] = setupPlayers(g, ['Dad', 'Mom'])
    // Disable Daily Doubles & hidden spaces for deterministic buzzer testing on (0,1).
    g.apply({ t: 'settings:update', patch: { dailyDoubles: false, boardSpaces: false } }, 'host')
    g.apply({ t: 'game:test' }, 'host')
    g.apply({ t: 'game:start' }, 'host')

    g.apply({ t: 'cursor:set', cat: 0, clue: 1 }, 'host') // $400
    assert.equal(g.apply({ t: 'cursor:select' }, 'host'), true)

    // Early buzz before opening applies freeze penalty
    assert.equal(g.apply({ t: 'buzz', playerId: dad!.id }, 'player'), true)
    assert.ok((g.state.buzzer?.frozenUntil?.[dad!.id] ?? 0) > Date.now())
    assert.equal(g.state.buzzer?.winnerId, null)

    // Open buzzers -> Mom buzzes in -> misses -> Dad can steal
    assert.equal(g.apply({ t: 'buzz:open' }, 'host'), true)
    assert.equal(g.apply({ t: 'buzz', playerId: mom!.id }, 'player'), true)
    assert.equal(g.state.buzzer?.winnerId, mom!.id)

    assert.equal(g.apply({ t: 'award', playerId: mom!.id, correct: false }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.score, -400)
    assert.equal(g.state.buzzer?.open, true)
    assert.ok(g.state.buzzer?.lockedOut.includes(mom!.id))

    assert.equal(g.apply({ t: 'buzz', playerId: dad!.id }, 'player'), true)
    assert.equal(g.apply({ t: 'award', playerId: dad!.id, correct: true }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.score, 400)
    assert.equal(g.state.phase, 'board')
    assert.equal(g.state.pickerId, dad!.id)

    // Undo restores active clue state
    assert.equal(g.undo(), true)
    assert.equal(g.state.phase, 'clue')
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.score, 0)
  })

  it('enforces Wager Mode stages, difficulty caps, phase-balanced powers, private hints, and Round 2 comeback boost', () => {
    const g = new Game()
    g.apply({ t: 'game:mode', mode: 'wager' }, 'host')
    g.apply({ t: 'settings:update', patch: { boardSpaces: false } }, 'host')
    const [dad, mom, kid] = setupPlayers(g, ['Dad', 'Mom', 'Kid'])
    g.apply({ t: 'player:junior', id: kid!.id, junior: true }, 'host')
    g.apply({ t: 'game:test' }, 'host')
    g.state.rounds[0]![0]!.clues[2]!.answer = 'Home Alone'
    g.apply({ t: 'game:start' }, 'host')

    // Players start with Brawl Coins (300 standard, 500 Junior) and buy cards from the Shop.
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.coins, 300)
    assert.equal(g.state.players.find((p) => p.id === kid!.id)!.coins, 500)
    // Grant Kid enough coins to stock a full tactical hand for this test.
    g.state.players.find((p) => p.id === kid!.id)!.coins = 3000
    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'skip' }, 'player'), true)
    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'double' }, 'player'), true)
    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'hint' }, 'player'), true)
    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'halve' }, 'player'), true)
    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'shield' }, 'player'), true)
    // Hand cap of 5 prevents buying a 6th card
    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'hint' }, 'player'), false)
    // Freeze is Classic-only and blocked in Wager Mode
    assert.equal(g.apply({ t: 'shop:buy', playerId: mom!.id, itemId: 'freeze' }, 'player'), false)

    // Row 2 (3★ -> max $1,500)
    g.apply({ t: 'cursor:set', cat: 0, clue: 2 }, 'host')
    assert.equal(g.apply({ t: 'cursor:select' }, 'host'), true)
    assert.equal(g.state.wagerClue?.stage, 'wager')
    assert.equal(publicView(g.state, null).rounds[0]![0]!.clues[2]!.prompt, '')

    // Pre-clue: Hint, Shield, Halve blocked; Double & Sit Out allowed
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'hint' }, 'player'), false)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'shield' }, 'player'), false)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'halve', targetId: mom!.id }, 'player'), false)

    // Bets clamped to $1,500 table cap
    assert.equal(g.apply({ t: 'wager:bet', playerId: dad!.id, amount: 2000 }, 'player'), true)
    assert.equal(g.state.wagerClue!.wagers[dad!.id], 1500)
    assert.equal(g.apply({ t: 'wager:bet', playerId: mom!.id, amount: 1000 }, 'player'), true)
    assert.equal(g.apply({ t: 'wager:bet', playerId: kid!.id, amount: 600 }, 'player'), true)

    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'skip', targetId: dad!.id }, 'player'), true)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'double' }, 'player'), true)
    assert.equal(g.state.wagerClue!.wagers[dad!.id], undefined)

    // Advance wager -> clue (POST-CLUE)
    assert.equal(g.apply({ t: 'wager:advance' }, 'host'), true)
    assert.equal(g.state.wagerClue!.stage, 'clue')
    assert.equal(g.apply({ t: 'power:use', playerId: mom!.id, kind: 'double' }, 'player'), false)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'skip', targetId: mom!.id }, 'player'), false)

    // Post-clue: Hint (private), Shield, Halve allowed
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'hint' }, 'player'), true)
    assert.equal(publicView(g.state, kid!.id).myHint, '2 words · H _ _ _   A _ _ _ _')
    assert.equal(publicView(g.state, mom!.id).myHint, null)
    assert.equal(publicView(g.state, null).myHint, null)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'halve', targetId: mom!.id }, 'player'), true)

    // Phones locked during clue stage -> unlocked in writing stage
    assert.equal(g.apply({ t: 'wager:response', playerId: kid!.id, text: 'Home Alone' }, 'player'), false)
    assert.equal(g.apply({ t: 'wager:advance' }, 'host'), true)
    assert.equal(g.apply({ t: 'wager:response', playerId: kid!.id, text: 'Home Alone' }, 'player'), true)
    assert.equal(g.apply({ t: 'wager:response', playerId: mom!.id, text: 'Elf' }, 'player'), true)
    assert.equal(g.apply({ t: 'wager:response', playerId: dad!.id, text: 'Home Alone' }, 'player'), false)

    // Judge -> Results -> Board
    assert.equal(g.apply({ t: 'wager:advance' }, 'host'), true)
    assert.equal(g.apply({ t: 'wager:mark', playerId: kid!.id, correct: true }, 'host'), true)
    assert.equal(g.apply({ t: 'wager:mark', playerId: mom!.id, correct: false }, 'host'), true)
    assert.equal(g.apply({ t: 'wager:advance' }, 'host'), true)
    assert.equal(g.state.wagerClue!.stage, 'results')
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.score, 2000)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.score, 1500)
    assert.equal(g.state.players.find((p) => p.id === kid!.id)!.score, 3200)

    const dadCoinsBefore = g.state.players.find((p) => p.id === dad!.id)!.coins!
    const momCoinsBefore = g.state.players.find((p) => p.id === mom!.id)!.coins!
    const kidCoinsBefore = g.state.players.find((p) => p.id === kid!.id)!.coins!
    assert.equal(g.apply({ t: 'wager:advance' }, 'host'), true)
    assert.equal(g.state.phase, 'board')
    assert.deepEqual(g.state.lastSkippedIds, [dad!.id])
    // Participation coins (+75 / +100 Junior) + correct bonus (+125 for Kid)
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.coins, dadCoinsBefore + 75)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.coins, momCoinsBefore + 75)
    assert.equal(g.state.players.find((p) => p.id === kid!.id)!.coins, kidCoinsBefore + 100 + 125)

    // Anti-repeat guard on next clue (buy another skip first)
    g.state.players.find((p) => p.id === kid!.id)!.coins = 1000
    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'skip' }, 'player'), true)
    g.apply({ t: 'cursor:set', cat: 0, clue: 0 }, 'host')
    g.apply({ t: 'cursor:select' }, 'host')
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'skip', targetId: dad!.id }, 'player'), false)
    g.apply({ t: 'clue:close' }, 'host')

    // Round 2 halftime boost: Mom is in last place ($1,500) so she gets +150 halftime + +400 comeback boost!
    const momBeforeR2 = g.state.players.find((p) => p.id === mom!.id)!.coins!
    const kidBeforeR2 = g.state.players.find((p) => p.id === kid!.id)!.coins!
    assert.equal(g.apply({ t: 'round:next' }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.coins, momBeforeR2 + 150 + 400)
    assert.equal(g.state.players.find((p) => p.id === kid!.id)!.coins, kidBeforeR2 + 250)
    // Purchased hand persists into Double Jeopardy
    assert.equal(g.state.players.find((p) => p.id === kid!.id)!.powerUps!.shield, 1)
    assert.equal(g.state.players.find((p) => p.id === kid!.id)!.powerUps!.skip, 1)
    assert.ok(g.state.boardBanner?.text.includes('COMEBACK BOOST'))
    assert.deepEqual(g.state.lastSkippedIds, [])
  })

  it('respects classicPowerUps toggle in Classic Mode without disabling Wager Mode', () => {
    const g = new Game()
    const [, kid] = setupPlayers(g, ['Dad', 'Kid'])
    g.apply({ t: 'settings:update', patch: { dailyDoubles: false, boardSpaces: false } }, 'host')
    g.apply({ t: 'player:junior', id: kid!.id, junior: true }, 'host')
    g.apply({ t: 'game:test' }, 'host')
    g.apply({ t: 'game:start' }, 'host')

    assert.equal(g.apply({ t: 'shop:buy', playerId: kid!.id, itemId: 'hint' }, 'player'), true)
    g.apply({ t: 'cursor:select' }, 'host')

    assert.equal(g.apply({ t: 'settings:update', patch: { classicPowerUps: false } }, 'host'), true)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'hint' }, 'player'), false)
    assert.equal(g.apply({ t: 'settings:update', patch: { classicPowerUps: true } }, 'host'), true)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'hint' }, 'player'), true)
  })

  it('supports Mystery Box, Board Traps (secret & opponent-only), Hijack Pick, Freeze 3s, Value Shift, and Swap Clue', () => {
    const g = new Game()
    const [dad, mom] = setupPlayers(g, ['Dad', 'Mom'])
    g.apply({ t: 'settings:update', patch: { dailyDoubles: false, boardSpaces: false, earlyBuzzFreeze: false } }, 'host')
    g.apply({ t: 'game:test' }, 'host')
    g.apply({ t: 'game:start' }, 'host')

    // Mystery box opens immediately and exposes myMystery only to the buyer
    g.state.players.find((p) => p.id === dad!.id)!.coins = 5000
    g.state.players.find((p) => p.id === mom!.id)!.coins = 5000
    assert.equal(g.apply({ t: 'shop:buy', playerId: dad!.id, itemId: 'mystery' }, 'player'), true)
    assert.ok((publicView(g.state, dad!.id).myMystery?.cards.length ?? 0) >= 1)
    assert.equal(publicView(g.state, mom!.id).myMystery, null)

    // Give Mom $2,000 so percentage traps have real numbers to test
    g.apply({ t: 'score:adjust', id: mom!.id, delta: 2000 }, 'host')

    // Plant a secret 🏴‍☠️ Steal 25% Trap on (1, 1) — first seed a hidden space & rival trap to verify override!
    g.state.rounds[0]![1]!.clues[1]!.hiddenSpace = 'coins'
    assert.equal(g.apply({ t: 'shop:buy', playerId: mom!.id, itemId: 'trapFreeze' }, 'player'), true)
    assert.equal(
      g.apply({ t: 'power:trap', playerId: mom!.id, cat: 1, clue: 1, kind: 'trapFreeze' }, 'player'),
      true,
    )
    assert.equal(g.state.rounds[0]![1]!.clues[1]!.hiddenSpace, undefined) // hidden space overridden!

    // Dad plants Steal 25% Trap on (1, 1), overriding Mom's Freeze Trap!
    assert.equal(g.apply({ t: 'shop:buy', playerId: dad!.id, itemId: 'trapSteal' }, 'player'), true)
    assert.equal(
      g.apply({ t: 'power:trap', playerId: dad!.id, cat: 1, clue: 1, kind: 'trapSteal' }, 'player'),
      true,
    )
    assert.deepEqual(publicView(g.state, dad!.id).myTraps, [{ cat: 1, clue: 1, kind: 'trapSteal' }])
    assert.deepEqual(publicView(g.state, mom!.id).myTraps, [])
    assert.deepEqual(publicView(g.state, null).myTraps, [])

    // When Mom picks (1, 1), Dad's Heist Trap steals 25% of $2,000 ($500) to Dad!
    g.state.pickerId = mom!.id
    g.apply({ t: 'cursor:set', cat: 1, clue: 1 }, 'host')
    assert.equal(g.apply({ t: 'cursor:select' }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.score, 500)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.score, 1500)
    assert.ok(g.state.boardBanner?.text.includes('HEIST TRAP'))
    g.apply({ t: 'pass' }, 'host')
    g.apply({ t: 'pass' }, 'host')

    // Type 1: 🪤 Freeze Trap locks out the picker for the entire clue!
    assert.equal(g.apply({ t: 'shop:buy', playerId: dad!.id, itemId: 'trapFreeze' }, 'player'), true)
    assert.equal(
      g.apply({ t: 'power:trap', playerId: dad!.id, cat: 1, clue: 2, kind: 'trapFreeze' }, 'player'),
      true,
    )
    g.state.pickerId = mom!.id
    g.apply({ t: 'cursor:set', cat: 1, clue: 2 }, 'host')
    assert.equal(g.apply({ t: 'cursor:select' }, 'host'), true)
    assert.ok(g.state.cluePowers?.skipped.includes(mom!.id))
    assert.ok(g.state.boardBanner?.text.includes('FREEZE TRAP'))
    assert.equal(g.apply({ t: 'buzz:open' }, 'host'), true)
    assert.equal(g.apply({ t: 'buzz', playerId: mom!.id }, 'player'), false)
    assert.equal(g.apply({ t: 'buzz', playerId: dad!.id }, 'player'), true)
    g.apply({ t: 'pass' }, 'host')
    g.apply({ t: 'pass' }, 'host')

    // Type 3: 💥 Lose 50% Trap wipes 50% of picker's score!
    assert.equal(g.apply({ t: 'shop:buy', playerId: dad!.id, itemId: 'trapHalve' }, 'player'), true)
    assert.equal(
      g.apply({ t: 'power:trap', playerId: dad!.id, cat: 1, clue: 3, kind: 'trapHalve' }, 'player'),
      true,
    )
    g.state.pickerId = mom!.id // Mom currently has $1,500 -> loses $750 -> $750
    g.apply({ t: 'cursor:set', cat: 1, clue: 3 }, 'host')
    assert.equal(g.apply({ t: 'cursor:select' }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.score, 750)
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.score, 500)
    assert.ok(g.state.boardBanner?.text.includes('WIPEOUT TRAP'))
    g.apply({ t: 'pass' }, 'host')
    g.apply({ t: 'pass' }, 'host')

    // 🔀 Hijack Pick + 📊 Value Shift +50% + 🔄 Swap Clue + ❄️ Freeze 3s
    assert.equal(g.apply({ t: 'shop:buy', playerId: mom!.id, itemId: 'hijack' }, 'player'), true)
    assert.equal(g.apply({ t: 'shop:buy', playerId: mom!.id, itemId: 'valueShift' }, 'player'), true)
    assert.equal(g.apply({ t: 'shop:buy', playerId: mom!.id, itemId: 'swap' }, 'player'), true)
    assert.equal(g.apply({ t: 'shop:buy', playerId: mom!.id, itemId: 'freeze' }, 'player'), true)

    assert.equal(g.apply({ t: 'power:hijack', playerId: mom!.id, cat: 2, clue: 1 }, 'player'), true)
    assert.equal(g.state.phase, 'clue')
    assert.deepEqual(g.state.active, { cat: 2, clue: 1 })
    assert.ok(g.state.boardBanner?.text.includes('HIJACKED'))

    assert.equal(g.apply({ t: 'power:use', playerId: mom!.id, kind: 'valueShift', shift: 'up' }, 'player'), true)
    assert.equal(g.state.cluePowers?.valueMultiplier, 1.5)
    assert.equal(g.apply({ t: 'power:use', playerId: mom!.id, kind: 'swap' }, 'player'), true)
    assert.equal(g.state.cluePowers?.swapped, true)
    // Second swap on same clue blocked
    assert.equal(g.apply({ t: 'power:use', playerId: mom!.id, kind: 'swap' }, 'player'), false)

    assert.equal(g.apply({ t: 'power:use', playerId: mom!.id, kind: 'freeze', targetId: dad!.id }, 'player'), true)
    assert.equal(g.apply({ t: 'buzz:open' }, 'host'), true)
    assert.equal(g.apply({ t: 'buzz', playerId: dad!.id }, 'player'), false)
    assert.equal(g.apply({ t: 'buzz', playerId: mom!.id }, 'player'), true)
    // $400 × 1.5 = +$600
    const momBeforeAward = g.state.players.find((p) => p.id === mom!.id)!.score
    assert.equal(g.apply({ t: 'award', playerId: mom!.id, correct: true }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.score, momBeforeAward + 600)
  })

  it('places secret Hidden Board Spaces and triggers them when picked (and strips them from publicView)', () => {
    const g = new Game()
    const [dad, mom] = setupPlayers(g, ['Dad', 'Mom'])
    g.apply({ t: 'settings:update', patch: { dailyDoubles: false, boardSpaces: true } }, 'host')
    g.apply({ t: 'game:test' }, 'host')
    g.apply({ t: 'game:start' }, 'host')

    const spacesInR1 = g.state.rounds[0]!.flatMap((c) => c.clues.filter((q) => q.hiddenSpace))
    assert.equal(spacesInR1.length, 5)
    // Public view never leaks hiddenSpace
    const pubBoard = publicView(g.state, dad!.id).rounds[0]!
    assert.ok(pubBoard.every((c) => c.clues.every((q) => !('hiddenSpace' in q))))

    // Force a known 'coins' hidden space on (0,0) and trigger it
    g.state.rounds[0]![0]!.clues[0]!.hiddenSpace = 'coins'
    g.state.pickerId = mom!.id
    const coinsBefore = g.state.players.find((p) => p.id === mom!.id)!.coins!
    g.apply({ t: 'cursor:set', cat: 0, clue: 0 }, 'host')
    assert.equal(g.apply({ t: 'cursor:select' }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.coins, coinsBefore + 250)
    assert.ok(g.state.boardBanner?.text.includes('BONUS STASH'))
    assert.equal(g.state.rounds[0]![0]!.clues[0]!.hiddenSpace, undefined)
  })

  it('lets the host move and swap Daily Doubles and hidden board spaces in preview and live play', () => {
    const g = new Game()
    setupPlayers(g, ['Dad', 'Mom'])
    g.apply({ t: 'game:test' }, 'host')

    // Clear all random specials in R1 and seed deterministic ones
    for (const c of g.state.rounds[0]!) {
      for (const q of c.clues) {
        q.dailyDouble = false
        delete q.hiddenSpace
      }
    }
    g.state.rounds[0]![0]!.clues[2]!.dailyDouble = true
    g.state.rounds[0]![1]!.clues[1]!.hiddenSpace = 'coins'
    g.state.rounds[0]![2]!.clues[3]!.hiddenSpace = 'tax'

    // Players cannot move specials
    assert.equal(
      g.apply(
        {
          t: 'board:moveSpecial',
          round: 0,
          kind: 'dailyDouble',
          from: { cat: 0, clue: 2 },
          to: { cat: 3, clue: 4 },
        },
        'player',
      ),
      false,
    )

    // Host moves Daily Double onto empty tile (3, 4) in lobby preview
    assert.equal(
      g.apply(
        {
          t: 'board:moveSpecial',
          round: 0,
          kind: 'dailyDouble',
          from: { cat: 0, clue: 2 },
          to: { cat: 3, clue: 4 },
        },
        'host',
      ),
      true,
    )
    assert.equal(g.state.rounds[0]![0]!.clues[2]!.dailyDouble, false)
    assert.equal(g.state.rounds[0]![3]!.clues[4]!.dailyDouble, true)

    // Host swaps two hidden spaces (1,1) <-> (2,3)
    assert.equal(
      g.apply(
        {
          t: 'board:moveSpecial',
          round: 0,
          kind: 'hiddenSpace',
          from: { cat: 1, clue: 1 },
          to: { cat: 2, clue: 3 },
        },
        'host',
      ),
      true,
    )
    assert.equal(g.state.rounds[0]![1]!.clues[1]!.hiddenSpace, 'tax')
    assert.equal(g.state.rounds[0]![2]!.clues[3]!.hiddenSpace, 'coins')

    // Moving Daily Double onto a hidden space swaps them cleanly
    assert.equal(
      g.apply(
        {
          t: 'board:moveSpecial',
          round: 0,
          kind: 'dailyDouble',
          from: { cat: 3, clue: 4 },
          to: { cat: 2, clue: 3 },
        },
        'host',
      ),
      true,
    )
    assert.equal(g.state.rounds[0]![2]!.clues[3]!.dailyDouble, true)
    assert.equal(g.state.rounds[0]![2]!.clues[3]!.hiddenSpace, undefined)
    assert.equal(g.state.rounds[0]![3]!.clues[4]!.dailyDouble, false)
    assert.equal(g.state.rounds[0]![3]!.clues[4]!.hiddenSpace, 'coins')

    // Undo restores previous placement
    assert.equal(g.undo(), true)
    assert.equal(g.state.rounds[0]![3]!.clues[4]!.dailyDouble, true)
    assert.equal(g.state.rounds[0]![2]!.clues[3]!.hiddenSpace, 'coins')
  })

  it('runs Final Jeopardy writing lock and one-by-one TV spotlight reveal', () => {
    const g = new Game()
    const [dad, mom] = setupPlayers(g, ['Dad', 'Mom'])
    g.apply({ t: 'game:test' }, 'host')
    g.apply({ t: 'game:start' }, 'host')
    g.apply({ t: 'score:adjust', id: dad!.id, delta: 2000 }, 'host')
    g.apply({ t: 'score:adjust', id: mom!.id, delta: 1000 }, 'host')

    assert.equal(g.apply({ t: 'final:start' }, 'host'), true)
    assert.equal(g.apply({ t: 'final:advance' }, 'host'), true) // wagers
    assert.equal(g.apply({ t: 'final:wager', playerId: dad!.id, amount: 1500 }, 'player'), true)
    assert.equal(g.apply({ t: 'final:wager', playerId: mom!.id, amount: 1000 }, 'player'), true)

    assert.equal(g.apply({ t: 'final:advance' }, 'host'), true) // clue (reading locked)
    assert.equal(g.apply({ t: 'final:response', playerId: dad!.id, text: 'Test' }, 'player'), false)

    assert.equal(g.apply({ t: 'final:advance' }, 'host'), true) // writing (unlocked)
    assert.equal(g.apply({ t: 'final:response', playerId: dad!.id, text: 'Test' }, 'player'), true)
    assert.equal(g.apply({ t: 'final:response', playerId: mom!.id, text: 'Wrong' }, 'player'), true)

    assert.equal(g.apply({ t: 'final:advance' }, 'host'), true) // adjudicate
    assert.equal(publicView(g.state, null).final!.answer, null)
    assert.equal(g.apply({ t: 'final:revealAnswer' }, 'host'), true)
    assert.equal(publicView(g.state, null).final!.answer, 'Test')

    // Reveal Mom first -> only Mom's response leaks; wager leaks only after mark
    assert.equal(g.apply({ t: 'final:revealPlayer', playerId: mom!.id }, 'host'), true)
    const pubBeforeMark = publicView(g.state, null).final!
    assert.equal(pubBeforeMark.responses[mom!.id], 'Wrong')
    assert.equal(pubBeforeMark.responses[dad!.id], undefined)
    assert.equal(pubBeforeMark.wagers[mom!.id], undefined)

    assert.equal(g.apply({ t: 'final:mark', playerId: mom!.id, correct: false }, 'host'), true)
    assert.equal(publicView(g.state, null).final!.wagers[mom!.id], 1000)
    assert.equal(g.apply({ t: 'final:mark', playerId: dad!.id, correct: true }, 'host'), true)

    assert.equal(g.apply({ t: 'final:advance' }, 'host'), true) // results
    assert.equal(g.state.phase, 'done')
    assert.equal(g.state.players.find((p) => p.id === dad!.id)!.score, 3500)
    assert.equal(g.state.players.find((p) => p.id === mom!.id)!.score, 0)
  })

  it('deals matching categories for family, adult, and extreme game difficulties', () => {
    const g = new Game()
    for (const diff of ['family', 'adult', 'extreme'] as const) {
      assert.equal(g.apply({ t: 'game:lobby' }, 'host'), true)
      assert.equal(g.apply({ t: 'game:difficulty', difficulty: diff }, 'host'), true)
      assert.equal(g.apply({ t: 'game:new' }, 'host'), true)
      assert.equal(g.state.phase, 'lobby')
      assert.equal(g.state.difficulty, diff)
      assert.equal(g.state.rounds[0]!.length, 6)
      assert.equal(g.state.rounds[1]!.length, 6)
    }
  })
})
