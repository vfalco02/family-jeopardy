import type { CSSProperties } from 'react'
import type { ClientMsg } from '../../../shared/protocol.js'
import { starsFor } from '../../../shared/rules.js'
import { isTrapKind, SHOP_BY_ID } from '../../../shared/shop.js'
import type { Cursor, GameMode, PublicClue, TrapKind } from '../../../shared/types.js'

export type BoardPickerMode = TrapKind | 'hijack'

const TRAP_META: Record<TrapKind, { title: string; sub: string; toast: string }> = {
  trapFreeze: {
    title: '🪤 Plant Freeze Trap',
    sub: 'Freezes out the first rival who picks this tile for the whole clue. Overrides any existing trap or hidden space.',
    toast: '🪤 Freeze Trap armed!',
  },
  trapSteal: {
    title: '🏴‍☠️ Plant Steal 25% Trap',
    sub: 'Steals 25% of the score from the first rival who picks this tile! Overrides any existing trap or hidden space.',
    toast: '🏴‍☠️ Steal 25% Trap armed!',
  },
  trapHalve: {
    title: '💥 Plant Lose 50% Trap',
    sub: 'Wipes out 50% of the score of the first rival who picks this tile! Overrides any existing trap or hidden space.',
    toast: '💥 Lose 50% Trap armed!',
  },
}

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
  myTraps: (Cursor & { kind: TrapKind })[]
  playerId: string
  onDone: (toast: string) => void
  onClose: () => void
  send: (m: ClientMsg) => void
}) {
  const cols = Math.max(1, board.length)
  const rows = Math.max(0, ...board.map((c) => c.clues.length))
  const isTrap = isTrapKind(mode)
  const trapCopy = isTrap ? TRAP_META[mode] : null

  const handlePick = (cat: number, clue: number) => {
    if (isTrap) {
      send({ t: 'power:trap', playerId, cat, clue, kind: mode })
      onDone(trapCopy!.toast)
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
      aria-label={isTrap ? trapCopy!.title : 'Hijack Pick'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={`buzz-modal board-picker-modal ${isTrap ? 'trap' : 'hijack'} ${mode}`}>
        <div className="buzz-modal-head">
          <div className="buzz-modal-title-wrap">
            <h2 className="buzz-modal-title">
              {isTrap ? trapCopy!.title : '🔀 Hijack Pick'}
            </h2>
            <p className="buzz-modal-sub">
              {isTrap
                ? trapCopy!.sub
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
              const existingTrap = !played
                ? myTraps.find((t) => t.cat === catIdx && t.clue === clueIdx)
                : undefined
              const sameSelfTrap = !!(isTrap && existingTrap && existingTrap.kind === mode)
              const disabled = played || sameSelfTrap
              const label = played
                ? '·'
                : gameMode === 'wager'
                  ? starsFor(clueIdx + 1)
                  : `$${sq.value}`

              return (
                <button
                  key={`${catIdx}-${clueIdx}`}
                  type="button"
                  className={`mini-tile${played ? ' played' : ''}${existingTrap ? ' trapped' : ''}${gameMode === 'wager' ? ' wager-stars' : ''}`}
                  disabled={disabled}
                  title={
                    played
                      ? 'Already played'
                      : sameSelfTrap
                        ? `You already planted ${SHOP_BY_ID[existingTrap.kind].name} here`
                        : existingTrap
                          ? `Replace your ${SHOP_BY_ID[existingTrap.kind].name} on ${cat.title} — ${label}`
                          : `${cat.title} — ${label}`
                  }
                  onClick={() => handlePick(catIdx, clueIdx)}
                >
                  <span className="mini-tile-val">{label}</span>
                  {existingTrap && (
                    <span className="mini-trap-badge" aria-label={SHOP_BY_ID[existingTrap.kind].name}>
                      {SHOP_BY_ID[existingTrap.kind].icon}
                    </span>
                  )}
                </button>
              )
            }),
          )}
        </div>

        {myTraps.length > 0 && (
          <div className="mini-board-legend">
            Your active {myTraps.length === 1 ? 'trap' : `${myTraps.length} traps`}:{' '}
            {myTraps.map((t) => SHOP_BY_ID[t.kind].icon).join(' ')} (tapping another trap type replaces it)
          </div>
        )}
      </div>
    </div>
  )
}
