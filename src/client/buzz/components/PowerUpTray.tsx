import { useEffect, useState } from 'react'
import type { ClientMsg } from '../../../shared/protocol.js'
import { emptyPowers, SHOP_BY_ID, shopItemsForMode } from '../../../shared/shop.js'
import type {
  CluePowers,
  GameMode,
  Player,
  PowerUpKind,
} from '../../../shared/types.js'

export type PowerPhase =
  | 'wager-pre'
  | 'wager-post'
  | 'classic-open'
  | 'classic-buzzed'
  | 'dd-pre'
  | 'dd-post'

const CLUE_POWER_KINDS: PowerUpKind[] = [
  'double',
  'valueShift',
  'hint',
  'shield',
  'swap',
  'freeze',
  'halve',
  'skip',
]

type PickerKind = 'skip' | 'halve' | 'freeze' | 'valueShift'

export function PowerUpTray({
  me,
  players,
  powers,
  lastSkippedIds,
  phase,
  gameMode,
  lockedOut,
  ddPlayerId,
  onPlaySound,
  send,
}: {
  me: Player
  players: Player[]
  powers: CluePowers | null
  lastSkippedIds: string[]
  phase: PowerPhase
  gameMode: GameMode
  lockedOut: boolean
  ddPlayerId: string | null
  onPlaySound: () => void
  send: (m: ClientMsg) => void
}) {
  const [pickingKind, setPickingKind] = useState<PickerKind | null>(null)
  const [showHelp, setShowHelp] = useState(false)

  const inv = { ...emptyPowers(), ...(me.powerUps ?? {}) }
  const hasHinted = !!powers?.hinted.includes(me.id)
  const hasShield = !!powers?.shielded.includes(me.id)
  const hasDouble = !!powers?.doubled.includes(me.id)
  const valueMultiplier = powers?.valueMultiplier ?? 1
  const isSwapped = !!powers?.swapped

  const opponents = players.filter((p) => p.id !== me.id)
  const isWager = phase === 'wager-pre' || phase === 'wager-post'
  const isDD = phase === 'dd-pre' || phase === 'dd-post'
  const isPreClue = phase === 'wager-pre' || phase === 'dd-pre'
  const isPostClue = !isPreClue
  const buzzWon = phase === 'classic-buzzed'
  const isOpponentDD = isDD && ddPlayerId !== me.id

  useEffect(() => {
    setPickingKind(null)
  }, [phase])

  useEffect(() => {
    if (pickingKind === 'valueShift' && valueMultiplier !== 1) {
      setPickingKind(null)
    }
  }, [pickingKind, valueMultiplier])

  const isActiveSelf = (kind: PowerUpKind): boolean => {
    if (kind === 'double') return hasDouble
    if (kind === 'hint') return hasHinted
    if (kind === 'shield') return hasShield
    return false
  }

  const lockReason = (kind: PowerUpKind): string | null => {
    switch (kind) {
      case 'hint':
        if (!isPostClue) return 'After clue'
        if (isOpponentDD) return 'Not your DD'
        if (lockedOut) return 'Locked out'
        return null
      case 'shield':
        if (!isPostClue) return 'After clue'
        if (isOpponentDD) return 'Not your DD'
        if (lockedOut) return 'Locked out'
        return null
      case 'double':
        if ((isWager || isDD) && !isPreClue) return 'Before clue'
        if (buzzWon) return 'Before buzz'
        if (isOpponentDD) return 'Not your DD'
        if (lockedOut) return 'Locked out'
        return null
      case 'freeze':
        if (isWager) return 'Classic only'
        if (isDD) return 'Not on DD'
        if (buzzWon) return 'Before buzz'
        if (opponents.length === 0) return 'No rivals'
        return null
      case 'valueShift':
        if (isWager && !isPreClue) return 'Before clue'
        if (isDD) return 'Not on DD'
        if (buzzWon) return 'Before buzz'
        if (valueMultiplier !== 1) return 'Already shifted'
        return null
      case 'swap':
        if (isWager && !isPostClue) return 'After clue'
        if (isDD) return 'Not on DD'
        if (buzzWon) return 'Before buzz'
        if (isSwapped) return 'Already swapped'
        return null
      case 'halve':
        if ((isWager || isDD) && !isPostClue) return 'After clue'
        if (opponents.length === 0) return 'No rivals'
        return null
      case 'skip':
        if (isWager && !isPreClue) return 'Before clue'
        if (isDD) return 'Not on DD'
        if (buzzWon) return 'Before buzz'
        if (opponents.length === 0) return 'No rivals'
        return null
      default:
        return 'Board only'
    }
  }

  const visibleKinds = CLUE_POWER_KINDS.filter(
    (kind) => (inv[kind] ?? 0) > 0 || isActiveSelf(kind),
  )

  const phaseBanner =
    phase === 'wager-pre'
      ? '🃏 Pre-Clue Cards'
      : phase === 'wager-post'
        ? '🃏 Post-Clue Cards'
        : phase === 'dd-pre'
          ? '🃏 Pre-Clue (Daily Double)'
          : phase === 'dd-post'
            ? '🃏 Post-Clue (Daily Double)'
            : phase === 'classic-buzzed'
              ? '🃏 Post-Buzz Cards'
              : '🃏 Power-Up Cards'

  const fire = (kind: PowerUpKind, opts?: { targetId?: string; shift?: 'up' | 'down' }) => {
    onPlaySound()
    setPickingKind(null)
    send({
      t: 'power:use',
      playerId: me.id,
      kind,
      ...(opts?.targetId ? { targetId: opts.targetId } : {}),
      ...(opts?.shift ? { shift: opts.shift } : {}),
    })
  }

  const handleCardTap = (kind: PowerUpKind) => {
    if (kind === 'skip' || kind === 'halve' || kind === 'freeze' || kind === 'valueShift') {
      setPickingKind((prev) => (prev === kind ? null : kind))
      return
    }
    fire(kind)
  }

  const activeText = (kind: PowerUpKind): string => {
    if (kind === 'double') return 'Active!'
    if (kind === 'hint') return 'Unlocked'
    if (kind === 'shield') return 'Protected!'
    return 'Active!'
  }

  const guideItems = shopItemsForMode(gameMode)

  return (
    <div className="power-tray">
      <div className="power-header">
        <span className="power-phase">
          {visibleKinds.length === 0
            ? 'No clue cards in hand — visit 🛒 Shop on the board'
            : phaseBanner}
        </span>
        <button
          type="button"
          className={`power-help-btn${showHelp ? ' open' : ''}`}
          aria-expanded={showHelp}
          onClick={() => setShowHelp((v) => !v)}
        >
          {showHelp ? '✕ Close' : '? Cards'}
        </button>
      </div>

      {showHelp && (
        <div className="power-guide" role="region" aria-label="Power-up card guide">
          {guideItems.map((item) => (
            <div key={item.id} className={`guide-item ${item.group}`}>
              <div className="guide-top">
                <span className="guide-name">
                  {item.icon} {item.name}
                  <span className="guide-cost"> · 🪙 {item.cost}</span>
                </span>
                <span className="guide-when">
                  {gameMode === 'wager' ? item.timingWager : item.timingClassic}
                </span>
              </div>
              <div className="guide-text">{item.help}</div>
            </div>
          ))}
        </div>
      )}

      {visibleKinds.length > 0 && (
        <div className="power-grid">
          {visibleKinds.map((kind) => {
            const meta = SHOP_BY_ID[kind]
            const count = inv[kind] ?? 0
            const active = isActiveSelf(kind)
            const lock = active ? null : lockReason(kind)
            const isPicking = pickingKind === kind
            const disabled = active || !!lock || count <= 0
            const ready = !active && !lock && count > 0

            return (
              <button
                key={kind}
                type="button"
                className={`pwr-btn ${meta.group}${active ? ' active' : ''}${isPicking ? ' picking' : ''}${ready ? ' ready' : ''}`}
                disabled={disabled}
                title={meta.help}
                onClick={() => handleCardTap(kind)}
              >
                <span className="pwr-top">
                  <span className="pwr-name">
                    {meta.icon} {meta.name}
                  </span>
                  <span className="pwr-cnt">{active ? 'ON' : `×${count}`}</span>
                </span>
                <span className="pwr-desc">
                  {active ? activeText(kind) : lock ?? meta.short}
                </span>
              </button>
            )
          })}
        </div>
      )}

      {pickingKind === 'valueShift' && (
        <div className="target-picker shift-picker">
          <div className="target-head">
            <span>📊 Choose clue value shift:</span>
            <button
              type="button"
              className="target-cancel"
              onClick={() => setPickingKind(null)}
            >
              ✕
            </button>
          </div>
          <div className="shift-choices">
            <button
              type="button"
              className="shift-btn up"
              onClick={() => fire('valueShift', { shift: 'up' })}
            >
              📈 +50% Value
            </button>
            <button
              type="button"
              className="shift-btn down"
              onClick={() => fire('valueShift', { shift: 'down' })}
            >
              📉 −50% Value
            </button>
          </div>
        </div>
      )}

      {(pickingKind === 'skip' || pickingKind === 'halve' || pickingKind === 'freeze') && (
        <div className="target-picker">
          <div className="target-head">
            <span>
              {pickingKind === 'skip'
                ? '🧊 Pick who sits out this clue:'
                : pickingKind === 'freeze'
                  ? '❄️ Pick whose buzzer to freeze for 3s:'
                  : '✂️ Pick whose bet/payout to cut in HALF:'}
            </span>
            <button
              type="button"
              className="target-cancel"
              onClick={() => setPickingKind(null)}
            >
              ✕
            </button>
          </div>
          <div className="target-list">
            {opponents.map((opp) => {
              const alreadySkipped = !!powers?.skipped.includes(opp.id)
              const alreadyHalved = !!powers?.halved.includes(opp.id)
              const alreadyFrozen = (powers?.freezeOnOpen?.[opp.id] ?? 0) > 0
              const safeFromSkip = pickingKind === 'skip' && lastSkippedIds.includes(opp.id)
              const ddProtected = pickingKind === 'skip' && ddPlayerId === opp.id
              const disabled =
                alreadySkipped ||
                safeFromSkip ||
                ddProtected ||
                (pickingKind === 'halve' && alreadyHalved) ||
                (pickingKind === 'freeze' && alreadyFrozen)
              const note = alreadySkipped
                ? 'sitting out'
                : safeFromSkip
                  ? 'safe this clue'
                  : ddProtected
                    ? 'Daily Double'
                    : pickingKind === 'halve' && alreadyHalved
                      ? 'already ½'
                      : pickingKind === 'freeze' && alreadyFrozen
                        ? 'already frozen'
                        : ''
              return (
                <button
                  key={opp.id}
                  type="button"
                  className="target-btn"
                  disabled={disabled}
                  onClick={() => fire(pickingKind, { targetId: opp.id })}
                >
                  <span>{opp.name}</span>
                  {note && <span className="target-note">{note}</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
