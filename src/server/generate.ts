import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'
import { ROUND_VALUES, type Category } from '../shared/types.js'
import { BANK_TOPICS, loadBank, saveBankPack, type BankCategory, type ClueDifficulty } from './bank.js'
import { builtInContent } from './sampleBoard.js'

const dataDir = () =>
  process.env.DATA_DIR
    ? resolve(process.env.DATA_DIR)
    : resolve(import.meta.dirname, '../../data')
const boardsDir = () => resolve(dataDir(), 'boards')
const ledgerFile = () => resolve(dataDir(), 'ledger.json')

/**
 * Values are assigned in code from ROUND_VALUES rather than asked for — one
 * less thing the model can get wrong, and the board layout depends on them.
 */
const GenClue = z.object({
  difficulty: z.number().int().min(1).max(5),
  prompt: z.string(),
  answer: z.string(),
  acceptable: z.array(z.string()),
})
const GenCategory = z.object({
  title: z.string(),
  topic: z.enum(BANK_TOPICS),
  clues: z.array(GenClue),
})
const GenGame = z.object({
  round1: z.array(GenCategory),
  round2: z.array(GenCategory),
  final: z.object({
    category: z.string(),
    prompt: z.string(),
    answer: z.string(),
    acceptable: z.array(z.string()),
  }),
})
type GenGame = z.infer<typeof GenGame>

export type Ledger = { categories: string[]; answers: string[]; usedBoards: string[] }

export type GeneratedBoard = {
  id: string
  createdAt: string
  topics: string
  rounds: Category[][]
  final: { category: string; prompt: string; answer: string; acceptable: string[] }
}

/**
 * Loose match so "A bat" and "Bats" count as the same answer. Deliberately
 * over-eager: a false positive costs one regenerated clue, a false negative
 * puts a question the family already played back on the board.
 */
export const normalizeAnswer = (a: string) => {
  const s = a
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(the|a|an) /, '')
  return singular(s)
}

const singular = (s: string) => {
  if (s.length <= 3) return s
  if (s.endsWith('ies')) return `${s.slice(0, -3)}y`
  if (/(ses|xes|zes|ches|shes)$/.test(s)) return s.slice(0, -2)
  if (s.endsWith('s') && !s.endsWith('ss')) return s.slice(0, -1)
  return s
}

const readLedger = (): Ledger => {
  try {
    const l = JSON.parse(readFileSync(ledgerFile(), 'utf8'))
    return {
      categories: l.categories ?? [],
      answers: l.answers ?? [],
      usedBoards: l.usedBoards ?? [],
    }
  } catch {
    return { categories: [], answers: [], usedBoards: [] }
  }
}

const writeLedger = (l: Ledger) => {
  mkdirSync(dataDir(), { recursive: true })
  writeFileSync(ledgerFile(), JSON.stringify(l, null, 2))
}

/**
 * Unified avoid list: everything in the local clue bank (`data/clues/`), the
 * built-in fallback board, and the recent generation ledger — deduplicated by
 * normalized key so the prompt stays clean and generated boards never repeat
 * bank clues.
 */
export const avoidList = (): Ledger => {
  const ledger = readLedger()
  const builtIn = builtInContent()
  const bank = loadBank()

  const bankCats = [
    ...bank.categories.map((c) => c.title),
    ...bank.finals.map((f) => f.category),
  ]
  const bankAnswers = [
    ...bank.categories.flatMap((c) => c.clues.map((q) => q.answer)),
    ...bank.finals.map((f) => f.answer),
  ]

  const dedupe = (items: string[], keyFn: (s: string) => string) => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const item of items) {
      const k = keyFn(item)
      if (!k || seen.has(k)) continue
      seen.add(k)
      out.push(item)
    }
    return out
  }

  return {
    categories: dedupe([...bankCats, ...builtIn.categories, ...ledger.categories], normalizeCategory),
    answers: dedupe([...bankAnswers, ...builtIn.answers, ...ledger.answers], normalizeAnswer),
    usedBoards: ledger.usedBoards,
  }
}

const SYSTEM = `You write Jeopardy boards for a family game night at home.

The players are children and teenagers aged 9 to 15, playing alongside their parents. Everyone plays on the same board, so each category needs to open somewhere a nine-year-old can reach and climb to somewhere that makes a fifteen-year-old think.

House style:
- A clue is a STATEMENT, not a question. "This planet is closest to the Sun." — not "Which planet is closest to the Sun?"
- The answer is a short, concrete person, place, thing or term. Never a sentence, never a list.
- Within a category the five clues run strictly easiest to hardest, tagged with "difficulty" 1 (easiest, $200/$400) through 5 (hardest, $1000/$2000).
- Round 2 is harder than round 1 across the board — its dollar values are doubled.
- "acceptable" holds other phrasings a host should count as correct: shortenings, common alternate names, a first name where the surname alone would do. Empty array when the answer only has one sensible form.
- Category titles are ALL CAPS and at most 22 characters, because they have to fit a TV grid.

Content rules:
- Nothing that needs knowledge of events after 2024.
- No violence, sexual content, addiction, or recent tragedy. Historical hardship is fine when handled plainly.
- Do not build a clue around a specific date unless the date is the famous part.
- Avoid clues that turn on a single obscure number.

The Final Jeopardy clue is different: every player wagers on it, so a clue only one person can answer makes for a flat ending. Aim for something most of the table can reach after a moment's thought — harder than a round 1 opener, easier than a round 2 closer.`

const buildUserPrompt = (topics: string, ledger: Ledger, problems?: string[]) => {
  const parts: string[] = [
    'Write a complete game: round 1 (6 categories x 5 clues), round 2 (6 different categories x 5 clues), and one Final Jeopardy clue.',
    'Spread the categories across different kinds of knowledge — science and nature, geography, history, language, things kids actually watch and play, sports, food, mythology. Two categories in the same game should never test nearly the same thing.',
  ]

  if (topics.trim()) {
    parts.push(
      `The family asked for these interests: ${topics.trim()}. Build at most two categories around them and choose the rest freely.`,
    )
  }

  if (ledger.categories.length) {
    parts.push(
      `These categories have been played recently. Do not reuse them or write near-identical ones:\n${ledger.categories.join(', ')}`,
    )
  }
  if (ledger.answers.length) {
    parts.push(
      `These answers have already been used. Every answer in this game must be different from all of them:\n${ledger.answers.join(', ')}`,
    )
  }
  if (problems?.length) {
    parts.push(
      `Your previous attempt was rejected for these reasons. Fix all of them:\n- ${problems.join('\n- ')}`,
    )
  }
  return parts.join('\n\n')
}

const normalizeCategory = (c: string) => c.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim()

/** Everything wrong with a candidate game, in host-readable form. */
export const validate = (game: GenGame, ledger: Ledger): string[] => {
  const problems: string[] = []
  const banned = new Set(ledger.answers.map(normalizeAnswer))
  const bannedCats = new Set(ledger.categories.map(normalizeCategory))
  const seen = new Map<string, string>()
  const seenCats = new Set<string>()

  for (const [name, round] of [
    ['round1', game.round1],
    ['round2', game.round2],
  ] as const) {
    if (round.length !== 6) problems.push(`${name} has ${round.length} categories, needs exactly 6`)
    for (const cat of round) {
      if (cat.clues.length !== 5)
        problems.push(`${name} category "${cat.title}" has ${cat.clues.length} clues, needs exactly 5`)
      if (cat.title.length > 22) problems.push(`category title "${cat.title}" is too long for the TV grid`)
      const catKey = normalizeCategory(cat.title)
      if (bannedCats.has(catKey)) problems.push(`category "${cat.title}" was used in a recent game`)
      if (seenCats.has(catKey)) problems.push(`category "${cat.title}" appears twice in this game`)
      seenCats.add(catKey)
      const diffs = new Set<number>()
      for (const clue of cat.clues) {
        if (!Number.isInteger(clue.difficulty) || clue.difficulty < 1 || clue.difficulty > 5)
          problems.push(`clue "${clue.answer}" in "${cat.title}" has invalid difficulty`)
        else if (diffs.has(clue.difficulty))
          problems.push(`duplicate difficulty ${clue.difficulty} in "${cat.title}"`)
        else diffs.add(clue.difficulty)
        if (!clue.prompt.trim() || !clue.answer.trim())
          problems.push(`empty clue or answer in "${cat.title}"`)
        if (clue.prompt.trim().endsWith('?'))
          problems.push(`clue "${clue.prompt}" in "${cat.title}" is phrased as a question`)
        const key = normalizeAnswer(clue.answer)
        if (banned.has(key)) problems.push(`answer "${clue.answer}" was used in a recent game`)
        const dupe = seen.get(key)
        if (dupe) problems.push(`answer "${clue.answer}" repeats "${dupe}" inside this game`)
        seen.set(key, clue.answer)
      }
    }
  }

  if (!game.final.prompt.trim() || !game.final.answer.trim())
    problems.push('empty Final Jeopardy prompt or answer')
  if (game.final.prompt.trim().endsWith('?'))
    problems.push(`final clue "${game.final.prompt}" is phrased as a question`)
  const finalCat = normalizeCategory(game.final.category)
  if (bannedCats.has(finalCat))
    problems.push(`final category "${game.final.category}" was used in a recent game`)
  if (seenCats.has(finalCat))
    problems.push(`final category "${game.final.category}" also appears on a board in this game`)

  const finalKey = normalizeAnswer(game.final.answer)
  if (banned.has(finalKey)) problems.push(`final answer "${game.final.answer}" was used in a recent game`)
  if (seen.has(finalKey))
    problems.push(`final answer "${game.final.answer}" also appears on a board in this game`)

  return problems
}

const toBoard = (game: GenGame, topics: string): GeneratedBoard => {
  const build = (cats: GenGame['round1'], round: number): Category[] =>
    cats.map((c) => {
      const ordered = [...c.clues].sort((a, b) => a.difficulty - b.difficulty)
      return {
        title: c.title.toUpperCase(),
        clues: ordered.map((q, i) => ({
          value: ROUND_VALUES[round]![i]!,
          prompt: q.prompt,
          answer: q.answer,
          acceptable: q.acceptable,
          played: false,
        })),
      }
    })

  return {
    id: `${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    topics,
    rounds: [build(game.round1, 0), build(game.round2, 1)],
    final: game.final,
  }
}

export class GenerationError extends Error {}

/**
 * One game from Claude. Retries once, handing the model its own validation
 * failures — a board that repeats last week's answers is the failure mode that
 * actually shows up, and it is cheaper to fix in a second call than by hand.
 */
export async function generateGame(topics = '', onProgress?: (s: string) => void): Promise<GeneratedBoard> {
  let client: Anthropic
  try {
    // Generous ceiling: a constrained board with a long avoid list has taken
    // well over ten minutes, and the default would cut it off mid-flight.
    client = new Anthropic({ timeout: 20 * 60 * 1000, maxRetries: 1 })
  } catch {
    throw new GenerationError('No ANTHROPIC_API_KEY. Add one to .env and restart the server.')
  }

  const ledger = avoidList()
  let problems: string[] | undefined

  for (let attempt = 1; attempt <= 2; attempt++) {
    onProgress?.(attempt === 1 ? 'Writing the board…' : 'Fixing a few clues…')

    // Streamed rather than a plain parse: 60 clues is a long generation and a
    // non-streaming request of this size is the documented way to hit an HTTP
    // timeout. finalMessage() still carries the parsed structured output.
    const res = await client.messages
      .stream({
        model: 'claude-opus-5',
        max_tokens: 16000,
        thinking: { type: 'adaptive' },
        system: SYSTEM,
        messages: [{ role: 'user', content: buildUserPrompt(topics, ledger, problems) }],
        output_config: { format: zodOutputFormat(GenGame) },
      })
      .finalMessage()

    const game = res.parsed_output
    if (!game) {
      problems = ['the response could not be parsed as a game']
      continue
    }

    problems = validate(game, ledger)
    if (problems.length === 0) {
      const board = toBoard(game, topics)
      saveBoard(board)
      // Also save into data/clues/ so generated categories and Final Jeopardy
      // immediately join the local clue bank and category picker.
      const toBankCats = (cats: GenGame['round1'], tier: 1 | 2): BankCategory[] =>
        cats.map((c) => ({
          title: c.title.toUpperCase(),
          tier,
          topic: c.topic,
          clues: [...c.clues]
            .sort((a, b) => a.difficulty - b.difficulty)
            .map(({ difficulty, prompt, answer, acceptable }) => ({
              difficulty: difficulty as ClueDifficulty,
              prompt,
              answer,
              acceptable,
            })),
        }))
      saveBankPack(`gen-${board.id}.json`, {
        categories: [...toBankCats(game.round1, 1), ...toBankCats(game.round2, 2)],
        finals: [
          {
            category: game.final.category.toUpperCase(),
            prompt: game.final.prompt,
            answer: game.final.answer,
            acceptable: game.final.acceptable,
          },
        ],
      })
      // Recorded for de-duplication as soon as it exists, so pre-generating
      // three boards in a row doesn't produce three boards that repeat each
      // other. Being *played* is tracked separately, at install time.
      recordGenerated(board)
      return board
    }
    console.warn(`generation attempt ${attempt} rejected:\n  ${problems.join('\n  ')}`)
  }

  throw new GenerationError(
    `Claude's board still had problems after a retry: ${problems?.slice(0, 3).join('; ')}`,
  )
}

export const saveBoard = (board: GeneratedBoard) => {
  const dir = boardsDir()
  mkdirSync(dir, { recursive: true })
  writeFileSync(resolve(dir, `${board.id}.json`), JSON.stringify(board, null, 2))
}

/** Fold a board's categories and answers into the do-not-repeat ledger. */
export const recordGenerated = (board: GeneratedBoard) => {
  const ledger = readLedger()
  // The final's category counts too — it was missing here, and two boards in a
  // row came back with the same Final Jeopardy category.
  const cats = [...board.rounds.flat().map((c) => c.title), board.final.category]
  const answers = [...board.rounds.flat().flatMap((c) => c.clues.map((q) => q.answer)), board.final.answer]
  writeLedger({
    ...ledger,
    // Keep the window bounded: the whole ledger goes into every prompt.
    categories: [...ledger.categories, ...cats].slice(-72),
    answers: [...ledger.answers, ...answers].slice(-360),
  })
}

/** Called when a board is actually loaded into a game, so it stops being offered. */
export const markBoardUsed = (id: string) => {
  const ledger = readLedger()
  writeLedger({ ...ledger, usedBoards: [...new Set([...ledger.usedBoards, id])].slice(-100) })
}

/** Pre-generated boards that have not been played yet, newest first. */
export const unplayedBoards = (): GeneratedBoard[] => {
  const used = new Set(readLedger().usedBoards)
  const dir = boardsDir()
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(readFileSync(resolve(dir, f), 'utf8')) as GeneratedBoard)
      .filter((b) => !used.has(b.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } catch {
    return []
  }
}
