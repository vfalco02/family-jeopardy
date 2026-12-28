import type { CatalogEntry, GameDifficulty } from './types.js'

/** Format a 1–5 difficulty tier as stars (★–★★★★★). */
export const starsFor = (difficulty: number): string =>
  '★'.repeat(Math.max(1, Math.min(5, Math.round(difficulty))))

/** Effective wager after ✂️ Halve (rounds to nearest whole dollar). */
export const effectiveWager = (rawWager: number, halved: boolean): number =>
  halved ? Math.round(rawWager / 2) : rawWager

export type ScoringModifiers = {
  halved: boolean
  doubled: boolean
  shielded: boolean
  junior: boolean
  juniorHalfPenalty: boolean
}

/**
 * Compute score delta for a Wager Mode clue.
 * - Halve slices the locked wager in half (affects both upside and downside).
 * - Double multiplies upside by 2× on a correct answer.
 * - Shield reduces wrong-answer loss to $0.
 * - Junior half-penalty cuts wrong-answer loss by 50% when unshielded.
 */
export const computeWagerDelta = (
  rawWager: number,
  mark: boolean | undefined,
  mods: ScoringModifiers,
): number => {
  if (mark === undefined) return 0
  const eff = effectiveWager(rawWager, mods.halved)
  if (mark) return mods.doubled ? eff * 2 : eff
  if (mods.shielded) return 0
  return -(mods.junior && mods.juniorHalfPenalty ? Math.round(eff / 2) : eff)
}

/**
 * Compute score delta for a Classic Mode clue or Daily Double.
 * - `valueMultiplier` (0.5 / 1 / 1.5 from 📊 Value Shift) scales base value first.
 * - Halve cuts correct payout in half (does NOT soften wrong-answer penalty).
 * - Double multiplies correct payout by 2×.
 * - Shield reduces wrong-answer loss to $0.
 * - Junior half-penalty cuts wrong-answer loss by 50% when unshielded.
 */
export const computeClassicDelta = (
  baseValue: number,
  correct: boolean,
  mods: ScoringModifiers,
  valueMultiplier = 1,
): number => {
  const shifted = Math.round(baseValue * valueMultiplier)
  if (correct) {
    const gain = mods.halved ? Math.round(shifted / 2) : shifted
    return mods.doubled ? gain * 2 : gain
  }
  if (mods.shielded) return 0
  return -(mods.junior && mods.juniorHalfPenalty ? Math.round(shifted / 2) : shifted)
}

/**
 * Auto-fill open category slots (up to 6) for Round 1 or Round 2, preferring
 * categories matching `difficulty`, with fresh game sets, diverse topics, and
 * avoiding `avoid` titles.
 */
export const fillTierCategories = (
  categories: CatalogEntry[],
  tier: 1 | 2,
  current: string[],
  avoid: string[] = [],
  difficulty: GameDifficulty = 'all',
): string[] => {
  const need = 6 - current.length
  if (need <= 0) return current
  const avoidSet = new Set(avoid)
  const rank = (c: CatalogEntry) =>
    (difficulty !== 'all' && c.level !== difficulty ? 100 : 0) +
    (c.freshSets > 0 ? (c.plays === 0 ? 0 : 1) : 2 + c.plays) +
    (avoidSet.has(c.title) ? 10 : 0)
  const pool = categories
    .filter((c) => c.tier === tier && !current.includes(c.title))
    .sort(() => Math.random() - 0.5)
  const levels = [...new Set(pool.map(rank))].sort((a, b) => a - b)
  const chosenTopics = new Set(
    categories.filter((c) => current.includes(c.title)).map((c) => c.topic),
  )
  const added: string[] = []
  for (const lvl of levels) {
    const atLevel = pool.filter((c) => rank(c) === lvl)
    for (const c of atLevel) {
      if (added.length === need) return [...current, ...added]
      if (chosenTopics.has(c.topic)) continue
      added.push(c.title)
      chosenTopics.add(c.topic)
    }
    for (const c of atLevel) {
      if (added.length === need) return [...current, ...added]
      if (!added.includes(c.title)) added.push(c.title)
    }
  }
  return [...current, ...added]
}
