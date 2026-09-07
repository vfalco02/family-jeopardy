/**
 * Pre-generate boards before game night: `npm run generate -- "space, marvel"`.
 * Saved to data/boards/ and offered by the host page's "Use a saved board".
 */
import { generateGame, GenerationError, unplayedBoards } from './generate.js'

try { process.loadEnvFile() } catch { /* no .env */ }

const topics = process.argv.slice(2).join(' ')
const count = Number(process.env.COUNT ?? 1)

for (let i = 1; i <= count; i++) {
  try {
    const board = await generateGame(topics, (s) => console.log(`  [${i}/${count}] ${s}`))
    console.log(`✓ ${board.id}`)
    for (const [n, round] of board.rounds.entries())
      console.log(`   round ${n + 1}: ${round.map((c) => c.title).join(' · ')}`)
    console.log(`   final:   ${board.final.category} — ${board.final.answer}`)
  } catch (err) {
    console.error(err instanceof GenerationError ? `✗ ${err.message}` : err)
    process.exit(1)
  }
}
console.log(`\n${unplayedBoards().length} board(s) ready to play.`)
