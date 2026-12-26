import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROUND_VALUES, type Category } from '../shared/types.js'

const BUILTIN_CLUES = resolve(import.meta.dirname, '../../data/clues')
const runtimeData = () =>
  process.env.DATA_DIR
    ? resolve(process.env.DATA_DIR)
    : resolve(import.meta.dirname, '../../data')
const runtimeClues = () => resolve(runtimeData(), 'clues')
const usageFile = () => resolve(runtimeData(), 'bank-usage.json')

export const BANK_TOPICS = [
  'science',
  'geography',
  'history',
  'nature',
  'screen',
  'food',
  'sports',
  'myth',
  'games',
  'language',
  'tech',
  'space',
  'books',
  'animals',
  'comics',
  'music',
  'misc',
] as const

export type BankTopic = (typeof BANK_TOPICS)[number]

/** 1 = easiest ($200/$400) through 5 = hardest ($1000/$2000). */
export type ClueDifficulty = 1 | 2 | 3 | 4 | 5

export type BankClue = {
  difficulty: ClueDifficulty
  prompt: string
  answer: string
  acceptable: string[]
}

/** Tier 1 plays in round 1, tier 2 in Double Jeopardy. */
export type BankCategory = {
  title: string
  tier: 1 | 2
  topic: string
  clues: BankClue[]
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
    const u = JSON.parse(readFileSync(usageFile(), 'utf8'))
    return { categories: u.categories ?? {}, finals: u.finals ?? {} }
  } catch {
    return { categories: {}, finals: {} }
  }
}

export const loadBank = (): Bank => {
  const bank: Bank = { categories: [], finals: [] }
  const extraClues = runtimeClues()
  const dirs = extraClues === BUILTIN_CLUES ? [BUILTIN_CLUES] : [BUILTIN_CLUES, extraClues]
  for (const dir of dirs) {
    let files: string[]
    try {
      files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
    } catch {
      continue
    }
    for (const file of files) {
      const pack = JSON.parse(readFileSync(resolve(dir, file), 'utf8'))
      bank.categories.push(...(pack.categories ?? []))
      bank.finals.push(...(pack.finals ?? []))
    }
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
  cats.map((c) => {
    const ordered = c.clues
      .map((q, idx) => ({ q, slot: q.difficulty ?? idx + 1, idx }))
      .sort((a, b) => a.slot - b.slot || a.idx - b.idx)
    return {
      title: c.title,
      clues: ordered.map(({ q }, i) => ({
        value: ROUND_VALUES[round]![i]!,
        prompt: q.prompt,
        answer: q.answer,
        acceptable: q.acceptable,
        played: false,
      })),
    }
  })

export type AssembledBoard = { id: string; rounds: Category[][]; final: BankFinal }

const writeUsage = (usage: Usage) => {
  try {
    mkdirSync(runtimeData(), { recursive: true })
    writeFileSync(usageFile(), JSON.stringify(usage, null, 2))
  } catch {
    // A read-only data dir just means less rotation, not a broken game.
  }
}

const boardId = () => `bank-${Date.now().toString(36)}`

/** Save a newly generated board as a drop-in clue pack so it joins the bank. */
export const saveBankPack = (filename: string, pack: Bank): string => {
  const dir = runtimeClues()
  mkdirSync(dir, { recursive: true })
  const dest = resolve(dir, filename)
  writeFileSync(dest, JSON.stringify(pack, null, 2))
  return dest
}

/** Mark a set of categories and a final as played once more. */
export const recordUse = (titles: string[], finalAnswer: string) => {
  const usage = readUsage()
  for (const t of titles) usage.categories[t] = (usage.categories[t] ?? 0) + 1
  usage.finals[finalAnswer] = (usage.finals[finalAnswer] ?? 0) + 1
  writeUsage(usage)
}

export const resetUsage = () => writeUsage({ categories: {}, finals: {} })

/**
 * What the host page shows in the picker: enough to choose from, without
 * shipping 300 clues to the phone on every refresh.
 */
export type CatalogEntry = { title: string; tier: 1 | 2; topic: string; plays: number }
export type CatalogFinal = { answer: string; category: string; plays: number }

export const catalog = (): { categories: CatalogEntry[]; finals: CatalogFinal[] } => {
  const bank = loadBank()
  const usage = readUsage()
  return {
    categories: bank.categories
      .map((c) => ({
        title: c.title,
        tier: c.tier,
        topic: c.topic,
        plays: usage.categories[c.title] ?? 0,
      }))
      // Unplayed first, then alphabetical — the host is usually looking for
      // something they haven't used yet.
      .sort((a, b) => a.plays - b.plays || a.title.localeCompare(b.title)),
    finals: bank.finals
      .map((f) => ({ answer: f.answer, category: f.category, plays: usage.finals[f.answer] ?? 0 }))
      .sort((a, b) => a.plays - b.plays || a.category.localeCompare(b.category)),
  }
}

/** Build a board from categories the host chose by title. */
export const buildBoard = (
  round1: string[],
  round2: string[],
  finalAnswer: string | null,
): AssembledBoard | null => {
  const bank = loadBank()
  const byTitle = new Map(bank.categories.map((c) => [c.title, c]))

  const pick = (titles: string[], tier: 1 | 2) => {
    if (new Set(titles).size !== 6) return null
    const cats = titles.map((t) => byTitle.get(t)).filter((c): c is BankCategory => !!c)
    return cats.length === 6 && cats.every((c) => c.tier === tier) ? cats : null
  }

  const r1 = pick(round1, 1)
  const r2 = pick(round2, 2)
  if (!r1 || !r2) return null

  const usage = readUsage()
  const final =
    bank.finals.find((f) => f.answer === finalAnswer) ??
    // No explicit choice: take the least-played final.
    [...bank.finals].sort(
      (a, b) => (usage.finals[a.answer] ?? 0) - (usage.finals[b.answer] ?? 0),
    )[0]
  if (!final) return null

  recordUse([...round1, ...round2], final.answer)
  return { id: boardId(), rounds: [toRound(r1, 0), toRound(r2, 1)], final }
}

/**
 * Auto-deal, kept as a shortcut for when the host doesn't want to choose.
 * Least-played first, spreading across topics.
 */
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

  recordUse([...r1, ...r2].map((c) => c.title), final.answer)
  return { id: boardId(), rounds: [toRound(r1, 0), toRound(r2, 1)], final }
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
