import type { CSSProperties } from 'react'
import { money } from '../../lib/format.js'
import type { Countdown } from '../../lib/useCountdown.js'
import { effectiveWager, starsFor } from '../../../shared/rules.js'
import {
  wagerSquareCap,
  type CluePowers,
  type Player,
  type PublicWagerClue,
} from '../../../shared/types.js'
import { PowerStrip } from './PowerStrip.js'
import { TimerBar } from './TimerBar.js'

export function WagerClueModal({
  wagerClue,
  clue,
  round,
  category,
  color,
  players,
  powers,
  revealedAnswer,
  countdown,
  juniorHalfPenalty,
}: {
  wagerClue: PublicWagerClue
  clue: { value: number; prompt: string }
  round: number
  category: string
  color: string
  players: Player[]
  powers: CluePowers | null
  revealedAnswer: string | null
  countdown: Countdown
  juniorHalfPenalty: boolean
}) {
  const valueMult = powers?.valueMultiplier ?? 1
  const tableCap = wagerSquareCap(wagerClue.difficulty, round, valueMult)
  const shiftPct = Math.round((valueMult - 1) * 100)
  const shiftLabel = shiftPct > 0 ? `+${shiftPct}%` : `−${Math.abs(shiftPct)}%`
  const stageBadge = {
    wager: '🎰 Place Wagers',
    clue: '📖 Listen to Clue',
    writing: '✍️ Write Answers',
    judge: '⚖️ Host Judging',
    results: '💰 Results',
  }[wagerClue.stage]

  const skipped = new Set(powers?.skipped ?? [])
  const halved = new Set(powers?.halved ?? [])
  const doubled = new Set(powers?.doubled ?? [])
  const shielded = new Set(powers?.shielded ?? [])
  const wagerReady = new Set(wagerClue.wagerReady)
  const respReady = new Set(wagerClue.responseReady)

  return (
    <div className="clue-backdrop">
      <div
        className={`clue-modal wager-modal stage-${wagerClue.stage}`}
        style={{ '--col-color': color } as CSSProperties}
      >
        <div className="clue-topbar">
          <span className="clue-cat-label">{category}</span>
          <span className="clue-val-badge">
            {starsFor(wagerClue.difficulty)} · {stageBadge}
          </span>
        </div>

        <div className="clue-modal-body wager-body">
          {powers && wagerClue.stage !== 'results' && (
            <PowerStrip powers={powers} players={players} />
          )}

          {wagerClue.stage === 'wager' && (
            <>
              <div className="wager-stars-hero">
                {starsFor(wagerClue.difficulty)}
                <span className="wager-cap-pill">MAX BET {money(tableCap)}</span>
                {valueMult !== 1 && (
                  <span className={`wager-shift-badge ${shiftPct > 0 ? 'up' : 'down'}`}>
                    📊 {shiftLabel}
                  </span>
                )}
              </div>
              <div className="dd-cat">{category}</div>
              <div className="dd-who">Stack your bet — 🔥 2× &amp; 🧊 Sit Out open now!</div>
              <div className="ready-pills">
                {players.map((p) => {
                  const isSkip = skipped.has(p.id)
                  const done = wagerReady.has(p.id)
                  return (
                    <span
                      key={p.id}
                      className={`ready-pill${isSkip ? ' frozen' : done ? ' done' : ''}`}
                    >
                      {p.junior ? '⭐ ' : ''}
                      {p.name}{' '}
                      {isSkip ? '🧊 FROZEN' : done ? '✓ Locked' : '…'}
                    </span>
                  )
                })}
              </div>
            </>
          )}

          {(wagerClue.stage === 'clue' || wagerClue.stage === 'writing' || wagerClue.stage === 'judge') && (
            <>
              <div className="clue-text">{clue.prompt}</div>
              {wagerClue.stage === 'clue' && (
                <div className="clue-hint">Listen to the host — writing opens shortly…</div>
              )}
              {wagerClue.stage === 'writing' && (
                <div className="clue-footer">
                  {countdown.active && <TimerBar countdown={countdown} />}
                  <div className="ready-pills">
                    {players.map((p) => {
                      const isSkip = skipped.has(p.id)
                      const done = respReady.has(p.id)
                      return (
                        <span
                          key={p.id}
                          className={`ready-pill${isSkip ? ' frozen' : done ? ' done' : ''}`}
                        >
                          {p.name} {isSkip ? '🧊' : done ? '✓' : '…'}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )}
              {wagerClue.stage === 'judge' && (
                <div className="clue-hint">Pencils down — host is scoring answers…</div>
              )}
            </>
          )}

          {wagerClue.stage === 'results' && (
            <>
              {revealedAnswer && (
                <div className="clue-answer">
                  <div className="clue-answer-label">✅ Correct Answer</div>
                  <div className="clue-answer-text">{revealedAnswer}</div>
                </div>
              )}
              <div className={`wager-results${players.length > 4 ? ' two-col' : ''}`}>
                {players.map((p) => {
                  const isSkip = skipped.has(p.id)
                  const isHalf = halved.has(p.id)
                  const isDbl = doubled.has(p.id)
                  const isShld = shielded.has(p.id)
                  const rawBet = wagerClue.wagers[p.id] ?? 0
                  const effBet = effectiveWager(rawBet, isHalf)
                  const resp = wagerClue.responses[p.id]
                  const mark = wagerClue.marks[p.id]
                  const delta = wagerClue.deltas?.[p.id] ?? 0
                  const deltaStr =
                    delta > 0 ? `+${money(delta)}` : delta < 0 ? `−${money(Math.abs(delta))}` : '$0'
                  return (
                    <div
                      key={p.id}
                      className={`wr-row${isSkip ? ' frozen' : mark === true ? ' ok' : mark === false ? ' bad' : ''}`}
                    >
                      <div className="wr-who">
                        <div className="wr-name">
                          {p.junior && <span className="jr-badge">⭐</span>}
                          <span>{p.name}</span>
                          {isSkip && <span className="wr-tag mischief">🧊 FROZEN</span>}
                          {!isSkip && isHalf && <span className="wr-tag mischief">✂️ ½</span>}
                          {!isSkip && isDbl && <span className="wr-tag boost">🔥 2×</span>}
                          {!isSkip && isShld && <span className="wr-tag boost">🛡️</span>}
                          {!isSkip && mark === false && !isShld && p.junior && juniorHalfPenalty && (
                            <span className="wr-tag jr">⭐ ½-loss</span>
                          )}
                        </div>
                        {!isSkip && (
                          <div className="wr-reply">
                            {resp ? `“${resp}”` : 'No answer'}
                          </div>
                        )}
                      </div>
                      <div className="wr-bet">
                        {isSkip ? '—' : isHalf ? `${money(rawBet)} → ${money(effBet)}` : money(rawBet)}
                      </div>
                      <div className={`wr-delta${delta > 0 ? ' pos' : delta < 0 ? ' neg' : ''}`}>
                        {isSkip ? '🧊' : deltaStr}
                      </div>
                      <div className={`wr-total${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</div>
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
