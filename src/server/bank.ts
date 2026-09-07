import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROUND_VALUES, type Category } from '../shared/types.js'

const CLUES = resolve(import.meta.dirname, '../../data/clues')
const USAGE = resolve(import.meta.dirname, '../../data/bank-usage.json')

/** Tier 1 plays in round 1, tier 2 in Double Jeopardy. */
export type BankCategory = {
  title: string
  tier: 1 | 2
  topic: string
  clues: { prompt: string; answer: string; acceptable: string[] }[]
}

export type BankFinal = {
  category: string
  prompt: string
  answer: string
  acceptable: string[]
}

export type Bank = { categories: BankCategory[]; finals: BankFinal[] }

/** Play counts, so the bank rotates instead of favouring whatever sorts first. */
type Usage = { categories: Record<string, number>; finals: Record<string, number> }

const readUsage = (): Usage => {
  try {
    const u = JSON.parse(readFileSync(USAGE, 'utf8'))
    return { categories: u.categories ?? {}, finals: u.finals ?? {} }
  } catch {
    return { categories: {}, finals: {} }
  }
}

export const loadBank = (): Bank => {
  const bank: Bank = { categories: [], finals: [] }
  let files: string[]
  try {
    files = readdirSync(CLUES).filter((f) => f.endsWith('.json')).sort()
  } catch {
    return bank
  }
  for (const file of files) {
    const pack = JSON.parse(readFileSync(resolve(CLUES, file), 'utf8'))
    bank.categories.push(...(pack.categories ?? []))
    bank.finals.push(...(pack.finals ?? []))
  }
  return bank
}

/**
 * Draw `count` categories from a tier, least-played first, spreading across
 * topics so a board doesn't come out as three animal categories in a row.
 *
 * Freshness wins over spread: topics are only a tiebreak *within* a usage
 * level. Sorting globally by usage and then filtering for new topics looks
 * equivalent but isn't — it will reach past an unplayed category to reuse a
 * played one just because the played one has a topic not yet on the board.
 */
const draw = (pool: BankCategory[], count: number, usage: Usage): BankCategory[] => {
  const uses = (c: BankCategory) => usage.categories[c.title] ?? 0
  const shuffled = [...pool].sort(() => Math.random() - 0.5)
  const levels = [...new Set(shuffled.map(uses))].sort((a, b) => a - b)

  const picked: BankCategory[] = []
  const topics = new Set<string>()

  for (const level of levels) {
    const atLevel = shuffled.filter((c) => uses(c) === level)
    for (const cat of atLevel) {
      if (picked.length === count) return picked
      if (topics.has(cat.topic)) continue
      picked.push(cat)
      topics.add(cat.topic)
    }
    // Exhaust this level regardless of topic before touching a more-played one.
    for (const cat of atLevel) {
      if (picked.length === count) return picked
      if (!picked.includes(cat)) picked.push(cat)
    }
  }
  return picked
}

const toRound = (cats: BankCategory[], round: number): Category[] =>
  cats.map((c) => ({
    title: c.title,
    clues: c.clues.map((q, i) => ({
      value: ROUND_VALUES[round]![i]!,
      prompt: q.prompt,
      answer: q.answer,
      acceptable: q.acceptable,
      played: false,
    })),
  }))

export type AssembledBoard = { id: string; rounds: Category[][]; final: BankFinal }

/** Build a game from the bank. Instant, offline, and free. */
export const assembleBoard = (): AssembledBoard | null => {
  const bank = loadBank()
  const usage = readUsage()
  const tier1 = bank.categories.filter((c) => c.tier === 1)
  const tier2 = bank.categories.filter((c) => c.tier === 2)
  if (tier1.length < 6 || tier2.length < 6 || bank.finals.length === 0) return null

  const r1 = draw(tier1, 6, usage)
  const r2 = draw(tier2, 6, usage)
  const final = [...bank.finals]
    .sort(() => Math.random() - 0.5)
    .sort((a, b) => (usage.finals[a.answer] ?? 0) - (usage.finals[b.answer] ?? 0))[0]!

  for (const c of [...r1, ...r2]) usage.categories[c.title] = (usage.categories[c.title] ?? 0) + 1
  usage.finals[final.answer] = (usage.finals[final.answer] ?? 0) + 1
  try {
    writeFileSync(USAGE, JSON.stringify(usage, null, 2))
  } catch {
    // A read-only data dir just means less rotation, not a broken game.
  }

  return {
    id: `bank-${Date.now().toString(36)}`,
    rounds: [toRound(r1, 0), toRound(r2, 1)],
    final,
  }
}

/** How many full games the bank can deal before any category comes back. */
export const bankStats = () => {
  const bank = loadBank()
  const t1 = bank.categories.filter((c) => c.tier === 1).length
  const t2 = bank.categories.filter((c) => c.tier === 2).length
  return {
    categories: bank.categories.length,
    clues: bank.categories.reduce((n, c) => n + c.clues.length, 0),
    finals: bank.finals.length,
    freshGames: Math.min(Math.floor(t1 / 6), Math.floor(t2 / 6), bank.finals.length),
  }
}
