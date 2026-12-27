import { useEffect, useState, type CSSProperties } from 'react'
import { money } from '../../lib/format.js'
import { COL_COLORS } from '../../lib/palette.js'
import { starsFor } from '../../../shared/rules.js'
import { wagerSquareCap, type GameState } from '../../../shared/types.js'

export function BoardPreviewPanel({
  state,
  isWager,
  pinnedR1,
  pinnedR2,
  pinnedFinal,
  onStartGame,
  onEditCategories,
  onRedeal,
}: {
  state: GameState
  isWager: boolean
  pinnedR1: string[]
  pinnedR2: string[]
  pinnedFinal: string | null
  onStartGame: () => void
  onEditCategories: () => void
  onRedeal: () => void
}) {
  const [tab, setTab] = useState<'r1' | 'r2' | 'final'>('r1')
  const [inspect, setInspect] = useState<{ round: number; cat: number; clue: number } | null>(null)

  useEffect(() => {
    setInspect(null)
  }, [state.boardId])

  const viewRoundIdx = tab === 'r2' ? 1 : 0
  const viewBoard = state.rounds[viewRoundIdx] ?? []
  const pinnedForRound = new Set(viewRoundIdx === 0 ? pinnedR1 : pinnedR2)
  const totalPinned = pinnedR1.length + pinnedR2.length
  const hasPins = totalPinned > 0 || pinnedFinal !== null
  const inspectedCat = inspect ? state.rounds[inspect.round]?.[inspect.cat] : null
  const inspectedClue = inspect ? inspectedCat?.clues[inspect.clue] : null

  return (
    <div className="preview-panel">
      <div className="preview-head">
        <div>
          <div className="preview-kicker">📋 Board preview · TV on Join QR</div>
          <div className="preview-sub">
            Tap any square to preview clues privately.
            {hasPins && ` 📌 ${totalPinned} picked categor${totalPinned === 1 ? 'y' : 'ies'} locked on re-deal.`}
          </div>
        </div>
      </div>

      <button
        type="button"
        className="advance"
        style={{ width: '100%' }}
        onClick={onStartGame}
      >
        ▶ Start Game on TV
      </button>

      <div className="preview-tabs" role="tablist">
        <button
          type="button"
          className={`mode-opt${tab === 'r1' ? ' active' : ''}`}
          onClick={() => { setTab('r1'); setInspect(null) }}
        >
          Round 1
        </button>
        <button
          type="button"
          className={`mode-opt${tab === 'r2' ? ' active' : ''}`}
          onClick={() => { setTab('r2'); setInspect(null) }}
        >
          Double
        </button>
        <button
          type="button"
          className={`mode-opt${tab === 'final' ? ' active' : ''}`}
          onClick={() => { setTab('final'); setInspect(null) }}
        >
          Final
        </button>
      </div>

      {tab === 'final' ? (
        state.bankFinal ? (
          <div className="clue-card preview-clue">
            <div className="meta">Final Jeopardy · {state.bankFinal.category}</div>
            <div className="prompt">{state.bankFinal.prompt}</div>
            <div className="answer">
              <div className="label">Answer</div>
              <div className="text">{state.bankFinal.answer}</div>
              {state.bankFinal.acceptable.length > 0 && (
                <div className="alts">also accept: {state.bankFinal.acceptable.join(' · ')}</div>
              )}
            </div>
          </div>
        ) : (
          <div className="status">Final Jeopardy will use the built-in sample clue.</div>
        )
      ) : (
        <>
          <div className="picker">
            {viewBoard.map((c, col) => (
              <div
                className="col"
                key={`${viewRoundIdx}-${c.title}`}
                style={{ '--col-color': COL_COLORS[col % COL_COLORS.length] } as CSSProperties}
              >
                <div className="head" title={c.title}>
                  {pinnedForRound.has(c.title) ? `📌 ${c.title}` : c.title}
                </div>
                {c.clues.map((q, row) => {
                  const isSelected =
                    inspect?.round === viewRoundIdx && inspect.cat === col && inspect.clue === row
                  return (
                    <button
                      key={row}
                      type="button"
                      className={`sq${isSelected ? ' cursor' : ''}${q.dailyDouble ? ' dd-mark' : ''}`}
                      onClick={() =>
                        setInspect(
                          isSelected ? null : { round: viewRoundIdx, cat: col, clue: row },
                        )
                      }
                    >
                      {isWager ? `${row + 1}★` : `$${q.value}${q.dailyDouble ? '★' : ''}`}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          {inspectedCat && inspectedClue && (
            <div className="clue-card preview-clue">
              <div className="buzz-head">
                <div className="meta">
                  {inspectedCat.title} —{' '}
                  {isWager
                    ? `${starsFor(inspect!.clue + 1)} (max ${money(wagerSquareCap(inspect!.clue + 1, inspect!.round))})`
                    : `$${inspectedClue.value}${inspectedClue.dailyDouble ? ' · ★ Daily Double' : ''}`}
                </div>
                <button type="button" className="tiny ghost" onClick={() => setInspect(null)}>
                  ✕
                </button>
              </div>
              <div className="prompt">{inspectedClue.prompt}</div>
              <div className="answer">
                <div className="label">Answer</div>
                <div className="text">{inspectedClue.answer}</div>
                {inspectedClue.acceptable.length > 0 && (
                  <div className="alts">also accept: {inspectedClue.acceptable.join(' · ')}</div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <div className="row2">
        <button type="button" onClick={onEditCategories}>
          ✏️ Edit categories
        </button>
        <button type="button" className="ghost" onClick={onRedeal}>
          {totalPinned > 0 && totalPinned < 12
            ? '🔀 Re-deal open slots'
            : totalPinned === 12
              ? '🔀 Re-deal clues'
              : '🔀 Re-deal'}
        </button>
      </div>
    </div>
  )
}
