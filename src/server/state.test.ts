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
    // Disable Daily Doubles for deterministic buzzer testing on (0,1).
    g.apply({ t: 'settings:update', patch: { dailyDoubles: false } }, 'host')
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

  it('enforces Wager Mode stages, difficulty caps, phase-balanced powers, private hints, and Round 2 refresh', () => {
    const g = new Game()
    g.apply({ t: 'game:mode', mode: 'wager' }, 'host')
    const [dad, mom, kid] = setupPlayers(g, ['Dad', 'Mom', 'Kid'])
    g.apply({ t: 'player:junior', id: kid!.id, junior: true }, 'host')
    g.apply({ t: 'game:test' }, 'host')
    g.state.rounds[0]![0]!.clues[2]!.answer = 'Home Alone'
    g.apply({ t: 'game:start' }, 'host')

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

    assert.equal(g.apply({ t: 'wager:advance' }, 'host'), true)
    assert.equal(g.state.phase, 'board')
    assert.deepEqual(g.state.lastSkippedIds, [dad!.id])

    // Anti-repeat guard on next clue + Round 2 refresh
    g.apply({ t: 'cursor:set', cat: 0, clue: 0 }, 'host')
    g.apply({ t: 'cursor:select' }, 'host')
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'skip', targetId: dad!.id }, 'player'), false)
    g.apply({ t: 'clue:close' }, 'host')

    assert.equal(g.apply({ t: 'round:next' }, 'host'), true)
    assert.equal(g.state.players.find((p) => p.id === kid!.id)!.powerUps!.skip, 2)
    assert.deepEqual(g.state.lastSkippedIds, [])
  })

  it('respects classicPowerUps toggle in Classic Mode without disabling Wager Mode', () => {
    const g = new Game()
    const [, kid] = setupPlayers(g, ['Dad', 'Kid'])
    g.apply({ t: 'settings:update', patch: { dailyDoubles: false } }, 'host')
    g.apply({ t: 'player:junior', id: kid!.id, junior: true }, 'host')
    g.apply({ t: 'game:test' }, 'host')
    g.apply({ t: 'game:start' }, 'host')
    g.apply({ t: 'cursor:select' }, 'host')

    assert.equal(g.apply({ t: 'settings:update', patch: { classicPowerUps: false } }, 'host'), true)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'hint' }, 'player'), false)
    assert.equal(g.apply({ t: 'settings:update', patch: { classicPowerUps: true } }, 'host'), true)
    assert.equal(g.apply({ t: 'power:use', playerId: kid!.id, kind: 'hint' }, 'player'), true)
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
