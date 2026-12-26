/**
 * `npm run check:bank` — validates every pack in data/clues/.
 * Run it after hand-editing clues; a duplicate answer across packs is the
 * failure that actually happens, and it is invisible by eye.
 */
import { bankStats, loadBank } from './bank.js'
import { normalizeAnswer } from './generate.js'

const bank = loadBank()
const problems: string[] = []
const seenAnswer = new Map<string, string>()
const seenTitle = new Set<string>()

for (const cat of bank.categories) {
  if (cat.clues.length !== 5) problems.push(`${cat.title}: ${cat.clues.length} clues, needs 5`)
  if (cat.title.length > 22) problems.push(`${cat.title}: title too long for the TV grid`)
  if (cat.tier !== 1 && cat.tier !== 2) problems.push(`${cat.title}: tier must be 1 or 2`)
  if (seenTitle.has(cat.title)) problems.push(`${cat.title}: duplicate category title`)
  seenTitle.add(cat.title)

  const seenDiff = new Set<number>()
  for (const clue of cat.clues) {
    if (!Number.isInteger(clue.difficulty) || clue.difficulty < 1 || clue.difficulty > 5) {
      problems.push(`${cat.title}: clue "${clue.answer}" has invalid difficulty ${String(clue.difficulty)} (needs 1–5)`)
    } else if (seenDiff.has(clue.difficulty)) {
      problems.push(`${cat.title}: duplicate difficulty ${clue.difficulty} ("${clue.answer}")`)
    } else {
      seenDiff.add(clue.difficulty)
    }
    if (!clue.prompt.trim() || !clue.answer.trim()) problems.push(`${cat.title}: empty prompt or answer`)
    if (clue.prompt.trim().endsWith('?')) problems.push(`${cat.title}: "${clue.prompt}" is phrased as a question`)
    const key = normalizeAnswer(clue.answer)
    const prev = seenAnswer.get(key)
    if (prev) problems.push(`duplicate answer: "${clue.answer}" (${cat.title}) vs "${prev}"`)
    else seenAnswer.set(key, `${clue.answer} (${cat.title})`)
  }
  if (cat.clues.length === 5 && seenDiff.size === 5) {
    for (let d = 1; d <= 5; d++) {
      if (!seenDiff.has(d)) problems.push(`${cat.title}: missing difficulty ${d}`)
    }
  }
}

for (const f of bank.finals) {
  const key = normalizeAnswer(f.answer)
  const prev = seenAnswer.get(key)
  if (prev) problems.push(`final "${f.answer}" duplicates ${prev}`)
  else seenAnswer.set(key, `${f.answer} (final)`)
}

const stats = bankStats()
const topics = new Map<string, number>()
for (const c of bank.categories) topics.set(c.topic, (topics.get(c.topic) ?? 0) + 1)

console.log(`categories : ${stats.categories}  (tier 1: ${bank.categories.filter((c) => c.tier === 1).length}, tier 2: ${bank.categories.filter((c) => c.tier === 2).length})`)
console.log(`clues      : ${stats.clues}`)
console.log(`finals     : ${stats.finals}`)
console.log(`topics     : ${[...topics].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(', ')}`)
console.log(`fresh games: ${stats.freshGames} before any category repeats`)

if (problems.length) {
  console.error(`\n${problems.length} problem(s):`)
  for (const p of problems) console.error(`  ${p}`)
  process.exit(1)
}
console.log('\nbank is clean')
