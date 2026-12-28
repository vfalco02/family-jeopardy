import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  ROUND_VALUES,
  type CatalogEntry,
  type CatalogFinal,
  type Category,
  type CategoryLevel,
  type GameDifficulty,
} from '../shared/types.js'

export type { CatalogEntry, CatalogFinal }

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
  level?: CategoryLevel
  clues: BankClue[]
}

export type BankFinal = {
  category: string
  level?: CategoryLevel
  prompt: string
  answer: string
  acceptable: string[]
}

export type Bank = { categories: BankCategory[]; finals: BankFinal[] }

/**
 * Play counts, so the bank rotates instead of favouring whatever sorts first.
 * `clues` tracks per-question usage inside each category (`title -> answer -> count`)
 * so adding 5 new clues (difficulties 1–5) to a previously played category unlocks
 * a fresh game set without repeating old questions.
 */
type Usage = {
  categories: Record<string, number>
  clues: Record<string, Record<string, number>>
  finals: Record<string, number>
}

const readRawUsage = (): Usage => {
  try {
    const u = JSON.parse(readFileSync(usageFile(), 'utf8'))
    return {
      categories: u.categories ?? {},
      clues: u.clues ?? {},
      finals: u.finals ?? {},
    }
  } catch {
    return { categories: {}, clues: {}, finals: {} }
  }
}

/**
 * Backfill per-clue usage for any category that was played before per-clue
 * tracking existed, so existing played categories immediately show their
 * questions as played (and any newly added questions show as fresh).
 */
const readUsage = (bank?: Bank): Usage => {
  const usage = readRawUsage()
  if (!bank) return usage
  let migrated = false
  for (const cat of bank.categories) {
    const plays = usage.categories[cat.title] ?? 0
    if (plays > 0 && !usage.clues[cat.title]) {
      const map: Record<string, number> = {}
      for (const q of cat.clues) map[q.answer] = plays
      usage.clues[cat.title] = map
      migrated = true
    }
  }
  if (migrated) writeUsage(usage)
  return usage
}

/** Run on server startup so persisted usage files migrate immediately. */
export const ensureUsageMigrated = () => {
  readUsage(loadBank())
}

const cluePlays = (usage: Usage, title: string, answer: string): number =>
  usage.clues[title]?.[answer] ?? 0

const categoryFreshness = (cat: BankCategory, usage: Usage) => {
  const freshBySlot = [0, 0, 0, 0, 0]
  let freshClues = 0
  cat.clues.forEach((q, idx) => {
    const slot = (q.difficulty ?? idx + 1) - 1
    if (cluePlays(usage, cat.title, q.answer) === 0) {
      freshClues += 1
      if (slot >= 0 && slot < 5) freshBySlot[slot] = (freshBySlot[slot] ?? 0) + 1
    }
  })
  const freshSets = Math.min(...freshBySlot)
  return { freshSets, freshClues, totalClues: cat.clues.length }
}

const LEVEL_DIRS = new Set<CategoryLevel>(['family', 'adult', 'extreme'])

/** Recursively collect all `.json` files under `dir`, sorted deterministically. */
export const collectClueFiles = (dir: string): { path: string; folderLevel?: CategoryLevel }[] => {
  const out: { path: string; folderLevel?: CategoryLevel }[] = []
  const walk = (cur: string, inheritedLevel?: CategoryLevel) => {
    let entries
    try {
      entries = readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    } catch {
      return
    }
    for (const entry of entries) {
      const full = resolve(cur, entry.name)
      if (entry.isDirectory()) {
        const nextLevel = LEVEL_DIRS.has(entry.name as CategoryLevel)
          ? (entry.name as CategoryLevel)
          : inheritedLevel
        walk(full, nextLevel)
      } else if (entry.isFile() && entry.name.endsWith('.json')) {
        out.push({ path: full, ...(inheritedLevel ? { folderLevel: inheritedLevel } : {}) })
      }
    }
  }
  walk(dir)
  return out
}

let cachedBank: { key: string; bank: Bank } | null = null

export const clearBankCache = () => {
  cachedBank = null
}

export const loadBank = (): Bank => {
  const extraClues = runtimeClues()
  const cacheKey = `${BUILTIN_CLUES}|${extraClues}`
  if (cachedBank && cachedBank.key === cacheKey) return cachedBank.bank

  const bank: Bank = { categories: [], finals: [] }
  const dirs = extraClues === BUILTIN_CLUES ? [BUILTIN_CLUES] : [BUILTIN_CLUES, extraClues]
  for (const dir of dirs) {
    for (const { path, folderLevel } of collectClueFiles(dir)) {
      const pack = JSON.parse(readFileSync(path, 'utf8'))
      for (const cat of pack.categories ?? []) {
        bank.categories.push(folderLevel && !cat.level ? { ...cat, level: folderLevel } : cat)
      }
      for (const fin of pack.finals ?? []) {
        bank.finals.push(folderLevel && !fin.level ? { ...fin, level: folderLevel } : fin)
      }
    }
  }
  cachedBank = { key: cacheKey, bank }
  return bank
}

/**
 * Draw `count` categories from a tier, prioritizing categories that still have
 * at least one fresh 5-clue game set, least-played first, spreading across
 * topics so a board doesn't come out as three animal categories in a row.
 */
const draw = (pool: BankCategory[], count: number, usage: Usage): BankCategory[] => {
  const rank = (c: BankCategory) => {
    const { freshSets } = categoryFreshness(c, usage)
    const plays = usage.categories[c.title] ?? 0
    // Bucket 0: never played with fresh set; Bucket 1: played before with fresh set;
    // Bucket 2+: exhausted categories ordered by play count.
    return freshSets > 0 ? (plays === 0 ? 0 : 1) : 2 + plays
  }
  const shuffled = [...pool].sort(() => Math.random() - 0.5)
  const levels = [...new Set(shuffled.map(rank))].sort((a, b) => a - b)

  const picked: BankCategory[] = []
  const topics = new Set<string>()

  for (const level of levels) {
    const atLevel = shuffled.filter((c) => rank(c) === level)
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

/**
 * Pick one clue per difficulty slot (1–5) for a category, always preferring
 * unplayed / least-played clues so adding extra clues to a category yields a
 * fresh game set without repeating previously played questions.
 */
const toRound = (cats: BankCategory[], round: number, usage: Usage): Category[] =>
  cats.map((c) => {
    const chosen: BankClue[] = []
    const bySlot = new Map<number, BankClue[]>()
    c.clues.forEach((q, idx) => {
      const slot = q.difficulty ?? idx + 1
      ;(bySlot.get(slot) ?? (bySlot.set(slot, []), bySlot.get(slot)!)).push(q)
    })

    for (let slot = 1; slot <= 5; slot++) {
      const candidates = bySlot.get(slot)
      if (!candidates || candidates.length === 0) continue
      const minPlays = Math.min(...candidates.map((q) => cluePlays(usage, c.title, q.answer)))
      const freshest = candidates.filter((q) => cluePlays(usage, c.title, q.answer) === minPlays)
      chosen.push(freshest[Math.floor(Math.random() * freshest.length)]!)
    }

    // Fallback if a legacy pack has non-standard difficulties.
    const finalClues =
      chosen.length === 5
        ? chosen
        : c.clues
            .map((q, idx) => ({ q, slot: q.difficulty ?? idx + 1, idx }))
            .sort((a, b) => a.slot - b.slot || a.idx - b.idx)
            .slice(0, 5)
            .map(({ q }) => q)

    return {
      title: c.title,
      clues: finalClues.map((q, i) => ({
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
  clearBankCache()
  return dest
}

/** Mark a dealt set of categories (and their exact dealt clues) and a final as played. */
export const recordUse = (
  categories: { title: string; clues: { answer: string }[] }[],
  finalAnswer: string,
) => {
  const bank = loadBank()
  const usage = readUsage(bank)
  for (const cat of categories) {
    usage.categories[cat.title] = (usage.categories[cat.title] ?? 0) + 1
    const clueMap = (usage.clues[cat.title] ??= {})
    for (const q of cat.clues) {
      clueMap[q.answer] = (clueMap[q.answer] ?? 0) + 1
    }
  }
  usage.finals[finalAnswer] = (usage.finals[finalAnswer] ?? 0) + 1
  writeUsage(usage)
}

export const resetUsage = () => writeUsage({ categories: {}, clues: {}, finals: {} })

/**
 * Draw a fresh replacement clue of the same category & difficulty (for 🔄 Swap Clue),
 * excluding any answers already used on this board.
 */
export const drawReplacementClue = (
  categoryTitle: string,
  difficulty: number,
  excludeAnswers: Iterable<string>,
): { prompt: string; answer: string; acceptable: string[] } | null => {
  const excluded = new Set([...excludeAnswers].map((a) => a.trim().toLowerCase()))
  if (categoryTitle.startsWith('TEST ')) {
    const n = excluded.size + 1
    return { prompt: `Swapped Test Clue #${n}`, answer: `Swapped Test ${n}`, acceptable: ['Test'] }
  }
  const bank = loadBank()
  const cat = bank.categories.find((c) => c.title === categoryTitle)
  if (!cat) return null
  const usage = readUsage(bank)
  const candidates = cat.clues.filter(
    (q) => q.difficulty === difficulty && !excluded.has(q.answer.trim().toLowerCase()),
  )
  const pool =
    candidates.length > 0
      ? candidates
      : cat.clues.filter((q) => !excluded.has(q.answer.trim().toLowerCase()))
  if (pool.length === 0) return null
  const minPlays = Math.min(...pool.map((q) => cluePlays(usage, cat.title, q.answer)))
  const freshest = pool.filter((q) => cluePlays(usage, cat.title, q.answer) === minPlays)
  const pick = freshest[Math.floor(Math.random() * freshest.length)]!
  return { prompt: pick.prompt, answer: pick.answer, acceptable: [...pick.acceptable] }
}

export const catalog = (): { categories: CatalogEntry[]; finals: CatalogFinal[] } => {
  const bank = loadBank()
  const usage = readUsage(bank)
  return {
    categories: bank.categories
      .map((c) => {
        const { freshSets, freshClues, totalClues } = categoryFreshness(c, usage)
        return {
          title: c.title,
          tier: c.tier,
          topic: c.topic,
          level: c.level ?? 'adult',
          plays: usage.categories[c.title] ?? 0,
          freshSets,
          freshClues,
          totalClues,
        }
      })
      // Categories with a fresh game set first (never played, then played with new clues),
      // then exhausted categories ordered by play count, then alphabetical.
      .sort(
        (a, b) =>
          Number(b.freshSets > 0) - Number(a.freshSets > 0) ||
          a.plays - b.plays ||
          a.title.localeCompare(b.title),
      ),
    finals: bank.finals
      .map((f) => ({
        answer: f.answer,
        category: f.category,
        level: f.level ?? 'adult',
        plays: usage.finals[f.answer] ?? 0,
      }))
      .sort((a, b) => a.plays - b.plays || a.category.localeCompare(b.category)),
  }
}

/** Build a board from categories the host chose by title. */
export const buildBoard = (
  round1: string[],
  round2: string[],
  finalAnswer: string | null,
  record = true,
  difficulty: GameDifficulty = 'all',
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

  const usage = readUsage(bank)
  const matchingFinals =
    difficulty === 'all'
      ? bank.finals
      : bank.finals.filter((f) => (f.level ?? 'adult') === difficulty)
  const finalPool = matchingFinals.length > 0 ? matchingFinals : bank.finals
  const final =
    bank.finals.find((f) => f.answer === finalAnswer) ??
    // No explicit choice: take the least-played final in the selected difficulty bucket.
    [...finalPool].sort(
      (a, b) => (usage.finals[a.answer] ?? 0) - (usage.finals[b.answer] ?? 0),
    )[0]
  if (!final) return null

  const rounds = [toRound(r1, 0, usage), toRound(r2, 1, usage)]
  if (record) recordUse(rounds.flat(), final.answer)
  return { id: boardId(), rounds, final }
}

/**
 * Auto-deal, kept as a shortcut for when the host doesn't want to choose.
 * Filters by `difficulty` when specified (falling back gracefully if a tier has < 6),
 * preferring categories with fresh game sets, least-played first, spreading across topics.
 */
export const assembleBoard = (
  record = true,
  difficulty: GameDifficulty = 'all',
): AssembledBoard | null => {
  const bank = loadBank()
  const usage = readUsage(bank)
  const allT1 = bank.categories.filter((c) => c.tier === 1)
  const allT2 = bank.categories.filter((c) => c.tier === 2)
  if (allT1.length < 6 || allT2.length < 6 || bank.finals.length === 0) return null

  const filterLevel = <T extends { level?: CategoryLevel }>(items: T[]) =>
    difficulty === 'all' ? items : items.filter((item) => (item.level ?? 'adult') === difficulty)

  const matchT1 = filterLevel(allT1)
  const matchT2 = filterLevel(allT2)
  const matchFinals = filterLevel(bank.finals)

  const r1 = draw(matchT1.length >= 6 ? matchT1 : allT1, 6, usage)
  const r2 = draw(matchT2.length >= 6 ? matchT2 : allT2, 6, usage)
  const finalPool = matchFinals.length > 0 ? matchFinals : bank.finals
  const final = [...finalPool]
    .sort(() => Math.random() - 0.5)
    .sort((a, b) => (usage.finals[a.answer] ?? 0) - (usage.finals[b.answer] ?? 0))[0]!

  const rounds = [toRound(r1, 0, usage), toRound(r2, 1, usage)]
  if (record) recordUse(rounds.flat(), final.answer)
  return { id: boardId(), rounds, final }
}

/** How many full games the bank can deal before any question repeats. */
export const bankStats = () => {
  const bank = loadBank()
  const sets = (tier: 1 | 2) =>
    bank.categories
      .filter((c) => c.tier === tier)
      .reduce((sum, c) => {
        const counts = [0, 0, 0, 0, 0]
        c.clues.forEach((q, idx) => {
          const slot = (q.difficulty ?? idx + 1) - 1
          if (slot >= 0 && slot < 5) counts[slot] = (counts[slot] ?? 0) + 1
        })
        return sum + Math.min(...counts)
      }, 0)
  return {
    categories: bank.categories.length,
    clues: bank.categories.reduce((n, c) => n + c.clues.length, 0),
    finals: bank.finals.length,
    freshGames: Math.min(Math.floor(sets(1) / 6), Math.floor(sets(2) / 6), bank.finals.length),
  }
}
