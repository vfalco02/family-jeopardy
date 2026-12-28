import { useEffect, useState, type CSSProperties } from 'react'
import { money } from '../../lib/format.js'
import { COL_COLORS } from '../../lib/palette.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import { starsFor } from '../../../shared/rules.js'
import { HIDDEN_SPACE_META } from '../../../shared/shop.js'
import { wagerSquareCap, type GameState } from '../../../shared/types.js'

type MovingSpecial = {
  cat: number
  clue: number
  kind: 'dailyDouble' | 'hiddenSpace'
  label: string
}

export function BoardPreviewPanel({
  state,
  isWager,
  pinnedR1,
  pinnedR2,
  pinnedFinal,
  onStartGame,
  onEditCategories,
  onRedeal,
  send,
}: {
  state: GameState
  isWager: boolean
  pinnedR1: string[]
  pinnedR2: string[]
  pinnedFinal: string | null
  onStartGame: () => void
  onEditCategories: () => void
  onRedeal: () => void
  send: (m: ClientMsg) => void
}) {
  const [tab, setTab] = useState<'r1' | 'r2' | 'final'>('r1')
  const [inspect, setInspect] = useState<{ round: number; cat: number; clue: number } | null>(null)
  const [moveMode, setMoveMode] = useState(false)
  const [moving, setMoving] = useState<MovingSpecial | null>(null)

  useEffect(() => {
    setInspect(null)
    setMoving(null)
  }, [state.boardId])

  const viewRoundIdx = tab === 'r2' ? 1 : 0
  const viewBoard = state.rounds[viewRoundIdx] ?? []
  const pinnedForRound = new Set(viewRoundIdx === 0 ? pinnedR1 : pinnedR2)
  const totalPinned = pinnedR1.length + pinnedR2.length
  const hasPins = totalPinned > 0 || pinnedFinal !== null
  const inspectedCat = inspect ? state.rounds[inspect.round]?.[inspect.cat] : null
  const inspectedClue = inspect ? inspectedCat?.clues[inspect.clue] : null

  const hasMovables = viewBoard.some((c) =>
    c.clues.some((q) => q.dailyDouble || (state.settings.boardSpaces && q.hiddenSpace)),
  )
  const hiddenCount = state.settings.boardSpaces
    ? viewBoard.reduce((sum, c) => sum + c.clues.filter((q) => q.hiddenSpace).length, 0)
    : 0

  const handleTileClick = (col: number, row: number) => {
    const q = viewBoard[col]?.clues[row]
    if (!q) return
    if (!moveMode) {
      const isSelected =
        inspect?.round === viewRoundIdx && inspect.cat === col && inspect.clue === row
      setInspect(isSelected ? null : { round: viewRoundIdx, cat: col, clue: row })
      return
    }
    if (!moving) {
      if (q.dailyDouble) {
        setMoving({ cat: col, clue: row, kind: 'dailyDouble', label: '★ Daily Double' })
      } else if (state.settings.boardSpaces && q.hiddenSpace) {
        const meta = HIDDEN_SPACE_META[q.hiddenSpace]
        setMoving({
          cat: col,
          clue: row,
          kind: 'hiddenSpace',
          label: `${meta.icon} ${meta.name}`,
        })
      }
      return
    }
    if (moving.cat === col && moving.clue === row) {
      setMoving(null)
      return
    }
    if (moving.kind === 'dailyDouble' && q.dailyDouble) {
      setMoving({ cat: col, clue: row, kind: 'dailyDouble', label: '★ Daily Double' })
      return
    }
    send({
      t: 'board:moveSpecial',
      round: viewRoundIdx,
      kind: moving.kind,
      from: { cat: moving.cat, clue: moving.clue },
      to: { cat: col, clue: row },
    })
    setMoving(null)
  }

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
          onClick={() => { setTab('r1'); setInspect(null); setMoving(null) }}
        >
          Round 1
        </button>
        <button
          type="button"
          className={`mode-opt${tab === 'r2' ? ' active' : ''}`}
          onClick={() => { setTab('r2'); setInspect(null); setMoving(null) }}
        >
          Double
        </button>
        <button
          type="button"
          className={`mode-opt${tab === 'final' ? ' active' : ''}`}
          onClick={() => { setTab('final'); setInspect(null); setMoving(null); setMoveMode(false) }}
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
          {hasMovables && (
            <div className="move-bar">
              <button
                type="button"
                className={`tiny move-toggle${moveMode ? ' active' : ''}`}
                onClick={() => {
                  setMoveMode((m) => !m)
                  setMoving(null)
                  setInspect(null)
                }}
              >
                {moveMode ? '✓ Done moving' : '🎯 Move DD / Tiles'}
              </button>
              {moveMode && (
                <span className="move-hint">
                  {moving
                    ? `Moving ${moving.label} — tap destination (or tap again to cancel)`
                    : 'Tap a ★ Daily Double or hidden tile to pick it up'}
                </span>
              )}
            </div>
          )}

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
                    !moveMode &&
                    inspect?.round === viewRoundIdx &&
                    inspect.cat === col &&
                    inspect.clue === row
                  const space =
                    state.settings.boardSpaces && q.hiddenSpace
                      ? HIDDEN_SPACE_META[q.hiddenSpace]
                      : null
                  const isSpecial = !!(q.dailyDouble || space)
                  const isPicked = !!(moving && moving.cat === col && moving.clue === row)
                  const tileTitle = q.dailyDouble
                    ? 'Daily Double'
                    : space
                      ? `Hidden space: ${space.label}`
                      : undefined
                  return (
                    <button
                      key={row}
                      type="button"
                      title={tileTitle}
                      className={`sq${isSelected ? ' cursor' : ''}${q.dailyDouble ? ' dd-mark' : ''}${space ? ` has-${space.tone}` : ''}${moveMode && !moving && isSpecial ? ' move-source' : ''}${isPicked ? ' moving-picked' : ''}${moveMode && moving && !isPicked ? ' move-target' : ''}`}
                      onClick={() => handleTileClick(col, row)}
                    >
                      <span className="sq-val">
                        {isWager ? `${row + 1}★` : `$${q.value}${q.dailyDouble ? '★' : ''}`}
                      </span>
                      {space && (
                        <span className={`sq-tag ${space.tone}`} aria-label={tileTitle}>
                          {space.icon}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          {hiddenCount > 0 && (
            <div className="board-intel">
              <div className="intel-row">
                <span className="intel-label">Hidden Tiles ({hiddenCount}):</span>
                <span className="intel-legend">
                  🪙 +250 · 🎁 Free Card · 💸 -$200 · ❄️ Sticky · 🏹 Robin Hood
                </span>
              </div>
            </div>
          )}

          {!moveMode && inspectedCat && inspectedClue && (
            <div className="clue-card preview-clue">
              <div className="buzz-head">
                <div className="meta">
                  {inspectedCat.title} —{' '}
                  {isWager
                    ? `${starsFor(inspect!.clue + 1)} (max ${money(wagerSquareCap(inspect!.clue + 1, inspect!.round))})`
                    : `$${inspectedClue.value}${inspectedClue.dailyDouble ? ' · ★ Daily Double' : ''}`}
                  {state.settings.boardSpaces && inspectedClue.hiddenSpace
                    ? ` · ${HIDDEN_SPACE_META[inspectedClue.hiddenSpace].icon} ${HIDDEN_SPACE_META[inspectedClue.hiddenSpace].name}`
                    : ''}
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
