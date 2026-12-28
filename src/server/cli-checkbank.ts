/**
 * `npm run check:bank` — validates every pack in data/clues/.
 * Run it after hand-editing clues; a duplicate answer across packs is the
 * failure that actually happens, and it is invisible by eye.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { bankStats, collectClueFiles, loadBank } from './bank.js'
import { normalizeAnswer } from './generate.js'

const bank = loadBank()
const problems: string[] = []
const seenAnswer = new Map<string, string>()
const seenTitle = new Set<string>()

const VALID_LEVELS = new Set(['family', 'adult', 'extreme'])

for (const { path, folderLevel } of collectClueFiles(resolve(import.meta.dirname, '../../data/clues'))) {
  if (!folderLevel) continue
  const pack = JSON.parse(readFileSync(path, 'utf8'))
  for (const cat of pack.categories ?? []) {
    if (cat.level && cat.level !== folderLevel) {
      problems.push(`${cat.title}: level "${cat.level}" does not match folder "${folderLevel}/"`)
    }
  }
  for (const fin of pack.finals ?? []) {
    if (fin.level && fin.level !== folderLevel) {
      problems.push(`final "${fin.category}": level "${fin.level}" does not match folder "${folderLevel}/"`)
    }
  }
}

for (const cat of bank.categories) {
  if (cat.clues.length < 5) problems.push(`${cat.title}: ${cat.clues.length} clues, needs at least 5`)
  if (cat.title.length > 22) problems.push(`${cat.title}: title too long for the TV grid`)
  if (cat.tier !== 1 && cat.tier !== 2) problems.push(`${cat.title}: tier must be 1 or 2`)
  if (!cat.level || !VALID_LEVELS.has(cat.level)) {
    problems.push(`${cat.title}: invalid or missing level "${String(cat.level)}" (needs family/adult/extreme)`)
  }
  if (seenTitle.has(cat.title)) problems.push(`${cat.title}: duplicate category title`)
  seenTitle.add(cat.title)

  const diffCounts = new Map<number, number>()
  for (const clue of cat.clues) {
    if (!Number.isInteger(clue.difficulty) || clue.difficulty < 1 || clue.difficulty > 5) {
      problems.push(`${cat.title}: clue "${clue.answer}" has invalid difficulty ${String(clue.difficulty)} (needs 1–5)`)
    } else {
      diffCounts.set(clue.difficulty, (diffCounts.get(clue.difficulty) ?? 0) + 1)
    }
    if (!clue.prompt.trim() || !clue.answer.trim()) problems.push(`${cat.title}: empty prompt or answer`)
    if (clue.prompt.trim().endsWith('?')) problems.push(`${cat.title}: "${clue.prompt}" is phrased as a question`)
    const key = normalizeAnswer(clue.answer)
    const prev = seenAnswer.get(key)
    if (prev) problems.push(`duplicate answer: "${clue.answer}" (${cat.title}) vs "${prev}"`)
    else seenAnswer.set(key, `${clue.answer} (${cat.title})`)
  }
  for (let d = 1; d <= 5; d++) {
    if (!diffCounts.get(d)) problems.push(`${cat.title}: missing difficulty ${d} clue`)
  }
}

for (const f of bank.finals) {
  if (!f.level || !VALID_LEVELS.has(f.level)) {
    problems.push(`final "${f.category}": invalid or missing level "${String(f.level)}"`)
  }
  const key = normalizeAnswer(f.answer)
  const prev = seenAnswer.get(key)
  if (prev) problems.push(`final "${f.answer}" duplicates ${prev}`)
  else seenAnswer.set(key, `${f.answer} (final)`)
}

const stats = bankStats()
const topics = new Map<string, number>()
for (const c of bank.categories) topics.set(c.topic, (topics.get(c.topic) ?? 0) + 1)

const levelSummary = (['family', 'adult', 'extreme'] as const).map((lvl) => {
  const t1 = bank.categories.filter((c) => c.level === lvl && c.tier === 1).length
  const t2 = bank.categories.filter((c) => c.level === lvl && c.tier === 2).length
  const fin = bank.finals.filter((f) => f.level === lvl).length
  return `${lvl} ${t1 + t2} (T1:${t1} T2:${t2} F:${fin})`
})

console.log(`categories : ${stats.categories}  (tier 1: ${bank.categories.filter((c) => c.tier === 1).length}, tier 2: ${bank.categories.filter((c) => c.tier === 2).length})`)
console.log(`levels     : ${levelSummary.join(' | ')}`)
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
