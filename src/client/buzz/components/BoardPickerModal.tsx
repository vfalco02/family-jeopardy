import type { CSSProperties } from 'react'
import type { ClientMsg } from '../../../shared/protocol.js'
import { starsFor } from '../../../shared/rules.js'
import type { Cursor, GameMode, PublicClue } from '../../../shared/types.js'

export type BoardPickerMode = 'trap' | 'hijack'

export function BoardPickerModal({
  mode,
  board,
  gameMode,
  myTraps,
  playerId,
  onDone,
  onClose,
  send,
}: {
  mode: BoardPickerMode
  board: { title: string; clues: PublicClue[] }[]
  gameMode: GameMode
  myTraps: Cursor[]
  playerId: string
  onDone: (toast: string) => void
  onClose: () => void
  send: (m: ClientMsg) => void
}) {
  const cols = Math.max(1, board.length)
  const rows = Math.max(0, ...board.map((c) => c.clues.length))
  const isTrap = mode === 'trap'

  const handlePick = (cat: number, clue: number) => {
    if (isTrap) {
      send({ t: 'power:trap', playerId, cat, clue })
      onDone('💣 Trap armed!')
    } else {
      send({ t: 'power:hijack', playerId, cat, clue })
      onDone('🔀 Pick hijacked!')
    }
  }

  return (
    <div
      className="buzz-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={isTrap ? 'Plant Board Trap' : 'Hijack Pick'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={`buzz-modal board-picker-modal ${mode}`}>
        <div className="buzz-modal-head">
          <div className="buzz-modal-title-wrap">
            <h2 className="buzz-modal-title">
              {isTrap ? '💣 Plant Board Trap' : '🔀 Hijack Pick'}
            </h2>
            <p className="buzz-modal-sub">
              {isTrap
                ? 'Secretly trap any unplayed square. First rival to pick it pays $200!'
                : 'Override the picker and immediately open any unplayed square!'}
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="Close board picker"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div
          className="mini-board-grid"
          style={{ '--mini-cols': cols } as CSSProperties}
        >
          {board.map((cat, catIdx) => (
            <div key={catIdx} className="mini-board-cat" title={cat.title}>
              {cat.title}
            </div>
          ))}

          {Array.from({ length: rows }, (_, clueIdx) =>
            board.map((cat, catIdx) => {
              const sq = cat.clues[clueIdx]
              const played = !sq || sq.played
              const trappedByMe =
                !played && myTraps.some((t) => t.cat === catIdx && t.clue === clueIdx)
              const disabled = played || (isTrap && trappedByMe)
              const label = played
                ? '·'
                : gameMode === 'wager'
                  ? starsFor(clueIdx + 1)
                  : `$${sq.value}`

              return (
                <button
                  key={`${catIdx}-${clueIdx}`}
                  type="button"
                  className={`mini-tile${played ? ' played' : ''}${trappedByMe ? ' trapped' : ''}${gameMode === 'wager' ? ' wager-stars' : ''}`}
                  disabled={disabled}
                  title={
                    played
                      ? 'Already played'
                      : trappedByMe
                        ? 'You already trapped this square'
                        : `${cat.title} — ${label}`
                  }
                  onClick={() => handlePick(catIdx, clueIdx)}
                >
                  <span className="mini-tile-val">{label}</span>
                  {trappedByMe && (
                    <span className="mini-trap-badge" aria-label="Your trap">
                      💣
                    </span>
                  )}
                </button>
              )
            }),
          )}
        </div>

        {myTraps.length > 0 && (
          <div className="mini-board-legend">
            💣 = Your secret {myTraps.length === 1 ? 'trap' : `${myTraps.length} traps`} on this board
          </div>
        )}
      </div>
    </div>
  )
}
