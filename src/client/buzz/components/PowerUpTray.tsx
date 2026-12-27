import { useEffect, useState } from 'react'
import type { ClientMsg } from '../../../shared/protocol.js'
import {
  startingPowers,
  type CluePowers,
  type Player,
  type PowerUpKind,
} from '../../../shared/types.js'

export type PowerPhase =
  | 'wager-pre'
  | 'wager-post'
  | 'classic-open'
  | 'classic-buzzed'
  | 'dd-pre'
  | 'dd-post'

export const POWER_GUIDE: {
  kind: PowerUpKind
  icon: string
  name: string
  short: string
  help: string
  timingWager: string
  timingClassic: string
  group: 'boost' | 'mischief'
}[] = [
  {
    kind: 'double',
    icon: '🔥',
    name: '2× Double',
    short: 'Double win',
    help: 'Doubles your payout if you get it right (normal risk if you miss).',
    timingWager: 'Before clue reveals',
    timingClassic: 'Before anyone buzzes',
    group: 'boost',
  },
  {
    kind: 'hint',
    icon: '💡',
    name: 'Hint',
    short: 'Letter clue',
    help: 'Privately shows word count & first letters (e.g. H _ _ _  A _ _ _ _) on your phone only.',
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
    group: 'boost',
  },
  {
    kind: 'shield',
    icon: '🛡️',
    name: 'Shield',
    short: '$0 if wrong',
    help: 'Emergency save — lose $0 if your answer is wrong.',
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
    group: 'boost',
  },
  {
    kind: 'skip',
    icon: '🧊',
    name: 'Sit Out',
    short: 'Freeze rival',
    help: "Force an opponent to sit out this clue. Can't hit the same player twice in a row.",
    timingWager: 'Before clue reveals',
    timingClassic: 'Before anyone buzzes',
    group: 'mischief',
  },
  {
    kind: 'halve',
    icon: '✂️',
    name: 'Halve',
    short: 'Cut bet ½',
    help: "Slices an opponent's locked wager (or Classic payout) in half on this clue.",
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
    group: 'mischief',
  },
]

export function PowerUpTray({
  me,
  players,
  powers,
  lastSkippedIds,
  phase,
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
  lockedOut: boolean
  ddPlayerId: string | null
  onPlaySound: () => void
  send: (m: ClientMsg) => void
}) {
  const [pickingKind, setPickingKind] = useState<'skip' | 'halve' | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  const inv = me.powerUps ?? startingPowers(me.junior)
  const hasHinted = !!powers?.hinted.includes(me.id)
  const hasShield = !!powers?.shielded.includes(me.id)
  const hasDouble = !!powers?.doubled.includes(me.id)
  const opponents = players.filter((p) => p.id !== me.id)
  const showMischief = me.junior || inv.skip > 0 || inv.halve > 0
  const isWager = phase === 'wager-pre' || phase === 'wager-post'

  useEffect(() => {
    setPickingKind(null)
  }, [phase])

  const phaseLockReason = (kind: PowerUpKind): string | null => {
    if (phase === 'wager-pre') {
      if (kind === 'hint' || kind === 'shield' || kind === 'halve') return 'After clue'
      return null
    }
    if (phase === 'wager-post') {
      if (kind === 'double' || kind === 'skip') return 'Before clue'
      return null
    }
    if (phase === 'classic-buzzed') {
      if (kind === 'double' || kind === 'skip') return 'Before buzz'
      return null
    }
    if (phase === 'dd-pre') {
      if (kind === 'skip') return 'Not on DD'
      if (kind !== 'double') return 'After clue'
      return null
    }
    if (phase === 'dd-post') {
      if (kind === 'skip') return 'Not on DD'
      if (kind === 'double') return 'Before clue'
      return null
    }
    return null
  }

  const phaseBanner =
    phase === 'wager-pre'
      ? '🃏 Pre-Clue: 🔥 2× & 🧊 Sit Out'
      : phase === 'wager-post'
        ? '🃏 Post-Clue: 💡 Hint · 🛡️ Shield · ✂️ Halve'
        : phase === 'dd-pre'
          ? '🃏 Pre-Clue: 🔥 2× available'
          : phase === 'dd-post'
            ? '🃏 Post-Clue: 💡 Hint · 🛡️ Shield · ✂️ Halve'
            : phase === 'classic-buzzed'
              ? '🃏 Post-Buzz: 💡 Hint · 🛡️ Shield · ✂️ Halve'
              : '🃏 Power-Up Cards'

  const fire = (kind: PowerUpKind, targetId?: string) => {
    onPlaySound()
    setPickingKind(null)
    send({ t: 'power:use', playerId: me.id, kind, ...(targetId ? { targetId } : {}) })
  }

  const doubleLock = phaseLockReason('double')
  const hintLock = phaseLockReason('hint')
  const shieldLock = phaseLockReason('shield')
  const skipLock = phaseLockReason('skip')
  const halveLock = phaseLockReason('halve')

  return (
    <div className="power-tray">
      <div className="power-header">
        <span className="power-phase">{phaseBanner}</span>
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
          {POWER_GUIDE.filter((g) => g.group === 'boost' || showMischief).map((g) => (
            <div key={g.kind} className={`guide-item ${g.group}`}>
              <div className="guide-top">
                <span className="guide-name">
                  {g.icon} {g.name}
                </span>
                <span className="guide-when">{isWager ? g.timingWager : g.timingClassic}</span>
              </div>
              <div className="guide-text">{g.help}</div>
            </div>
          ))}
        </div>
      )}

      <div className="power-row">
        <button
          type="button"
          className={`pwr-btn boost${hasDouble ? ' active' : ''}${!hasDouble && !doubleLock && !lockedOut && inv.double > 0 ? ' ready' : ''}`}
          disabled={hasDouble || !!doubleLock || lockedOut || inv.double <= 0}
          title="Double your payout if you get it right (normal risk on miss)"
          onClick={() => fire('double')}
        >
          <span className="pwr-top">
            <span>🔥 2×</span>
            <span className="pwr-cnt">{hasDouble ? 'ON' : `×${inv.double}`}</span>
          </span>
          <span className="pwr-desc">{hasDouble ? 'Active!' : doubleLock ?? 'Double win'}</span>
        </button>

        <button
          type="button"
          className={`pwr-btn boost${hasHinted ? ' active' : ''}${!hasHinted && !hintLock && !lockedOut && inv.hint > 0 ? ' ready' : ''}`}
          disabled={hasHinted || !!hintLock || lockedOut || inv.hint <= 0}
          title="Privately reveal word count and first letters of the answer"
          onClick={() => fire('hint')}
        >
          <span className="pwr-top">
            <span>💡 Hint</span>
            <span className="pwr-cnt">{hasHinted ? 'ON' : `×${inv.hint}`}</span>
          </span>
          <span className="pwr-desc">{hasHinted ? 'Unlocked' : hintLock ?? 'Letter clue'}</span>
        </button>

        <button
          type="button"
          className={`pwr-btn boost${hasShield ? ' active' : ''}${!hasShield && !shieldLock && !lockedOut && inv.shield > 0 ? ' ready' : ''}`}
          disabled={hasShield || !!shieldLock || lockedOut || inv.shield <= 0}
          title="Lose $0 if your answer is wrong"
          onClick={() => fire('shield')}
        >
          <span className="pwr-top">
            <span>🛡️ Shield</span>
            <span className="pwr-cnt">{hasShield ? 'ON' : `×${inv.shield}`}</span>
          </span>
          <span className="pwr-desc">{hasShield ? 'Protected!' : shieldLock ?? '$0 if wrong'}</span>
        </button>
      </div>

      {showMischief && opponents.length > 0 && (
        <div className="power-row mischief-row">
          <button
            type="button"
            className={`pwr-btn mischief${pickingKind === 'skip' ? ' picking' : ''}${!skipLock && inv.skip > 0 ? ' ready' : ''}`}
            disabled={!!skipLock || inv.skip <= 0}
            title="Force an opponent to sit out this clue"
            onClick={() => setPickingKind((k) => (k === 'skip' ? null : 'skip'))}
          >
            <span className="pwr-top">
              <span>🧊 Sit Out</span>
              <span className="pwr-cnt">×{inv.skip}</span>
            </span>
            <span className="pwr-desc">{skipLock ?? 'Freeze rival'}</span>
          </button>

          <button
            type="button"
            className={`pwr-btn mischief${pickingKind === 'halve' ? ' picking' : ''}${!halveLock && inv.halve > 0 ? ' ready' : ''}`}
            disabled={!!halveLock || inv.halve <= 0}
            title="Cut an opponent's locked bet or payout in half"
            onClick={() => setPickingKind((k) => (k === 'halve' ? null : 'halve'))}
          >
            <span className="pwr-top">
              <span>✂️ Halve</span>
              <span className="pwr-cnt">×{inv.halve}</span>
            </span>
            <span className="pwr-desc">{halveLock ?? 'Cut bet ½'}</span>
          </button>
        </div>
      )}

      {pickingKind && (
        <div className="target-picker">
          <div className="target-head">
            <span>
              {pickingKind === 'skip'
                ? '🧊 Pick who sits out this clue:'
                : '✂️ Pick whose bet/payout to cut in HALF:'}
            </span>
            <button type="button" className="target-cancel" onClick={() => setPickingKind(null)}>
              ✕
            </button>
          </div>
          <div className="target-list">
            {opponents.map((opp) => {
              const alreadySkipped = !!powers?.skipped.includes(opp.id)
              const alreadyHalved = !!powers?.halved.includes(opp.id)
              const safeFromSkip = pickingKind === 'skip' && lastSkippedIds.includes(opp.id)
              const ddProtected = pickingKind === 'skip' && ddPlayerId === opp.id
              const disabled =
                alreadySkipped ||
                safeFromSkip ||
                ddProtected ||
                (pickingKind === 'halve' && alreadyHalved)
              const note = alreadySkipped
                ? 'frozen'
                : safeFromSkip
                  ? 'safe this clue'
                  : ddProtected
                    ? 'Daily Double'
                    : pickingKind === 'halve' && alreadyHalved
                      ? 'already ½'
                      : ''
              return (
                <button
                  key={opp.id}
                  type="button"
                  className="target-btn"
                  disabled={disabled}
                  onClick={() => fire(pickingKind, opp.id)}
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
