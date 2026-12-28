import {
  makeHintPattern,
  type FinalStage,
  type GameState,
  type PublicState,
} from '../../shared/types.js'
import { clueAt, FINAL_STAGES } from './context.js'

const revealedFrom = (stage: FinalStage, from: FinalStage) =>
  FINAL_STAGES.indexOf(stage) >= FINAL_STAGES.indexOf(from)

/** Board & player clients get everything except the answers (plus private hint/traps/mystery). */
export const publicView = (s: GameState, forPlayerId?: string | null): PublicState => {
  const { bankFinal: _withheld, traps, lastMysteryDraw, ...rest } = s
  const activeClueObj = s.active ? clueAt(s, s.active) : null
  const hidePrompt = s.dailyDouble?.stage === 'wager' || s.wagerClue?.stage === 'wager'
  const showRevealedAnswer = !!(activeClueObj && (s.answerRevealed || s.wagerClue?.stage === 'results'))
  const myHint =
    forPlayerId &&
    activeClueObj &&
    !hidePrompt &&
    s.cluePowers?.hinted.includes(forPlayerId)
      ? makeHintPattern(activeClueObj.answer)
      : null
  const myTraps = forPlayerId
    ? (traps ?? [])
        .filter((t) => t.round === s.round && t.byId === forPlayerId)
        .map(({ cat, clue, kind }) => ({ cat, clue, kind }))
    : []
  const myMystery = forPlayerId ? (lastMysteryDraw?.[forPlayerId] ?? null) : null

  const fin = s.final
  const revealedIds = fin?.revealedIds ?? []
  const revealedSet = new Set(revealedIds)

  const publicFinal =
    fin &&
    (() => {
      const isResults = fin.stage === 'results'
      const isAdjudicate = fin.stage === 'adjudicate'
      const responses: Record<string, string> = {}
      const marks: Record<string, boolean> = {}
      const wagers: Record<string, number> = {}

      if (isResults) {
        Object.assign(responses, fin.responses)
        Object.assign(marks, fin.marks)
        Object.assign(wagers, fin.wagers)
      } else if (isAdjudicate) {
        for (const id of revealedSet) {
          if (id in fin.responses) responses[id] = fin.responses[id]!
          if (id in fin.marks) {
            marks[id] = fin.marks[id]!
            // Only reveal a spotlighted player's wager once the host has marked them ✓ or ✕.
            if (id in fin.wagers) wagers[id] = fin.wagers[id]!
          }
        }
      }

      return {
        stage: fin.stage,
        category: fin.category,
        prompt: revealedFrom(fin.stage, 'clue') ? fin.prompt : null,
        answer: isResults || (isAdjudicate && fin.answerRevealed) ? fin.answer : null,
        wagers,
        wagerReady: fin.wagerReady,
        wagerBy: fin.wagerBy ?? {},
        responses,
        responseReady: Object.keys(fin.responses),
        responseBy: fin.responseBy ?? {},
        marks,
        answerRevealed: !!fin.answerRevealed,
        revealedIds: isAdjudicate || isResults ? revealedIds : [],
        spotlightId: isAdjudicate ? (fin.spotlightId ?? null) : null,
      }
    })()

  const wc = s.wagerClue
  const publicWagerClue =
    wc &&
    (() => {
      const isResults = wc.stage === 'results'
      const wagers: Record<string, number> = {}
      const responses: Record<string, string> = {}
      if (isResults) {
        Object.assign(wagers, wc.wagers)
        Object.assign(responses, wc.responses)
      } else if (forPlayerId) {
        // Let a player (and their teammates) see their own submitted wager/response without leaking to others.
        if (forPlayerId in wc.wagers) wagers[forPlayerId] = wc.wagers[forPlayerId]!
        if (forPlayerId in wc.responses) responses[forPlayerId] = wc.responses[forPlayerId]!
      }
      return {
        stage: wc.stage,
        difficulty: wc.difficulty,
        wagers,
        wagerReady: wc.wagerReady,
        wagerBy: wc.wagerBy ?? {},
        responses,
        responseReady: Object.keys(wc.responses),
        responseBy: wc.responseBy ?? {},
        marks: isResults ? wc.marks : {},
        deltas: isResults ? wc.deltas : undefined,
      }
    })()

  return {
    ...rest,
    revealedAnswer: showRevealedAnswer ? activeClueObj!.answer : null,
    myHint,
    myTraps,
    myMystery,
    // Keep staged lobby boards private to the host until the game actually starts.
    rounds:
      s.phase === 'lobby'
        ? [[], []]
        : s.rounds.map((board, rIdx) =>
            board.map((c, cIdx) => ({
              title: c.title,
              clues: c.clues.map(({ value, prompt, played }, qIdx) => ({
                value,
                prompt:
                  hidePrompt &&
                  rIdx === s.round &&
                  s.active?.cat === cIdx &&
                  s.active?.clue === qIdx
                    ? ''
                    : prompt,
                played,
              })),
            })),
          ),
    final: publicFinal,
    wagerClue: publicWagerClue,
  }
}
