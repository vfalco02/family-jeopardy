import { useEffect, useState } from 'react'
import { money } from '../../lib/format.js'
import type { Countdown } from '../../lib/useCountdown.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import { computeWagerDelta, effectiveWager, starsFor } from '../../../shared/rules.js'
import {
  wagerClueCap,
  wagerClueMin,
  wagerSquareCap,
  type CluePowers,
  type Player,
  type WagerClueState,
} from '../../../shared/types.js'
import { CluePowerBadges, PowerBadges } from './PowerBadges.js'

export function WagerHostPanel({
  wagerClue,
  round,
  powers,
  players,
  teamMode,
  timersEnabled,
  juniorHalfPenalty,
  countdown,
  category,
  prompt,
  answer,
  acceptable,
  send,
}: {
  wagerClue: WagerClueState
  round: number
  powers: CluePowers | null
  players: Player[]
  teamMode: boolean
  timersEnabled: boolean
  juniorHalfPenalty: boolean
  countdown: Countdown
  category: string
  prompt: string
  answer: string
  acceptable: string[]
  send: (m: ClientMsg) => void
}) {
  const valueMultiplier = powers?.valueMultiplier ?? 1
  const baseCap = wagerSquareCap(wagerClue.difficulty, round)
  const tableCap = wagerSquareCap(wagerClue.difficulty, round, valueMultiplier)
  const shiftPct = Math.round((valueMultiplier - 1) * 100)
  const shiftLabel = shiftPct > 0 ? `+${shiftPct}%` : `−${Math.abs(shiftPct)}%`
  const skipped = new Set(powers?.skipped ?? [])
  const halved = new Set(powers?.halved ?? [])
  const doubled = new Set(powers?.doubled ?? [])
  const shielded = new Set(powers?.shielded ?? [])
  const activePlayers = players.filter((p) => !skipped.has(p.id))
  const readyCount = activePlayers.filter((p) => wagerClue.wagerReady.includes(p.id)).length
  const respCount = activePlayers.filter((p) => p.id in wagerClue.responses).length
  const markCount = activePlayers.filter((p) => p.id in wagerClue.marks).length

  return (
    <div className="clue-card">
      <div className="meta">
        🎰 {category} · {starsFor(wagerClue.difficulty)} · Max{' '}
        {valueMultiplier !== 1 ? (
          <>
            <span className="val-strike">{money(baseCap)}</span> →{' '}
            <span className={valueMultiplier > 1 ? 'val-up' : 'val-down'}>
              {money(tableCap)} ({shiftLabel})
            </span>
          </>
        ) : (
          money(tableCap)
        )}
      </div>
      <CluePowerBadges powers={powers} players={players} />
      <div className="prompt">{prompt}</div>
      <div className="answer">
        <div className="label">Answer</div>
        <div className="text">{answer}</div>
        {acceptable.length > 0 && (
          <div className="alts">also accept: {acceptable.join(' · ')}</div>
        )}
      </div>

      {wagerClue.stage === 'wager' && (
        <>
          <h2>
            Wagers ({readyCount}/{activePlayers.length} locked in)
          </h2>
          <div className="status" style={{ padding: '0 0 2px', textAlign: 'left' }}>
            Pre-clue cards open now: 🔥 2× Double, 📊 Value Shift &amp; 🧊 Sit Out.
          </div>
          <div className="players">
            {players.map((p) =>
              skipped.has(p.id) ? (
                <div key={p.id} className="final-status-row frozen-row">
                  <span style={{ fontWeight: 700 }}>
                    {p.junior ? '⭐ ' : ''}
                    {p.name}
                  </span>
                  <span className="final-pill frozen">🧊 Frozen out</span>
                </div>
              ) : (
                <WagerClueInput
                  key={p.id}
                  player={p}
                  difficulty={wagerClue.difficulty}
                  round={round}
                  valueMultiplier={valueMultiplier}
                  value={
                    wagerClue.wagers[p.id] ??
                    wagerClueMin(p.score, wagerClue.difficulty, round, valueMultiplier)
                  }
                  ready={wagerClue.wagerReady.includes(p.id)}
                  by={teamMode ? wagerClue.wagerBy?.[p.id] : undefined}
                  powers={powers}
                  send={send}
                />
              ),
            )}
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            📺 Reveal clue on TV
          </button>
          <button type="button" className="ghost" onClick={() => send({ t: 'clue:close' })}>
            Back to board
          </button>
        </>
      )}

      {wagerClue.stage === 'clue' && (
        <div className="buzz-panel open">
          <div className="buzz-tag">🔒 Reading clue — phones locked</div>
          <div className="status" style={{ padding: 0, textAlign: 'left' }}>
            Read the clue aloud (post-clue cards 💡 Hint, 🛡️ Shield, 🔄 Swap &amp; ✂️ Halve are open now), then tap below to start
            answer entry{timersEnabled ? ' and the countdown timer' : ''}.
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            {timersEnabled ? '⏱️ Start timer & allow answers' : '🔓 Allow answers'}
          </button>
        </div>
      )}

      {wagerClue.stage === 'writing' && (
        <>
          <h2>
            Answers ({respCount}/{activePlayers.length} in)
            {countdown.active && (
              <span className="picker-turn">
                {' '}· {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s`}
              </span>
            )}
          </h2>
          <div className="players">
            {players.map((p) => {
              const isSkip = skipped.has(p.id)
              const submitted = p.id in wagerClue.responses
              const by = teamMode ? wagerClue.responseBy?.[p.id] : undefined
              return (
                <div className={`final-status-row${isSkip ? ' frozen-row' : ''}`} key={p.id}>
                  <span style={{ fontWeight: 700 }}>
                    {p.junior ? '⭐ ' : ''}
                    {p.name} <PowerBadges id={p.id} powers={powers} />
                  </span>
                  <span className={`final-pill${isSkip ? ' frozen' : submitted ? ' ready' : ''}`}>
                    {isSkip ? '🧊 Frozen' : submitted ? (by ? `✓ ${by}` : '✓ In') : 'Typing…'}
                  </span>
                </div>
              )
            })}
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            🛑 Pencils down — judge answers
          </button>
        </>
      )}

      {wagerClue.stage === 'judge' && (
        <>
          <h2>
            Judge answers ({markCount}/{activePlayers.length} marked)
          </h2>
          <div className="award">
            {players.map((p) => {
              const isSkip = skipped.has(p.id)
              if (isSkip) {
                return (
                  <div className="final-status-row frozen-row" key={p.id}>
                    <span style={{ fontWeight: 700 }}>
                      {p.junior ? '⭐ ' : ''}
                      {p.name}
                    </span>
                    <span className="final-pill frozen">🧊 Frozen out ($0)</span>
                  </div>
                )
              }
              const mark = wagerClue.marks[p.id]
              const resp = wagerClue.responses[p.id]
              const rawBet =
                wagerClue.wagers[p.id] ??
                wagerClueMin(p.score, wagerClue.difficulty, round, valueMultiplier)
              const isHalf = halved.has(p.id)
              const effBet = effectiveWager(rawBet, isHalf)
              const delta = computeWagerDelta(rawBet, mark, {
                halved: isHalf,
                doubled: doubled.has(p.id),
                shielded: shielded.has(p.id),
                junior: !!p.junior,
                juniorHalfPenalty,
              })
              const rowClass = mark === true ? ' is-yes' : mark === false ? ' is-no' : ''
              return (
                <div className={`award-row final-judge-row${rowClass}`} key={p.id}>
                  <div className="nm">
                    <div className="judge-head">
                      <span>
                        {p.junior ? '⭐ ' : ''}
                        {p.name}
                      </span>
                      <PowerBadges id={p.id} powers={powers} />
                      <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 12 }}>
                        {isHalf ? `${money(rawBet)}→${money(effBet)}` : money(rawBet)}
                        {mark === true
                          ? ` (+${money(delta)})`
                          : mark === false
                            ? ` (−${money(Math.abs(delta))})`
                            : ''}
                      </span>
                    </div>
                    <div className={`final-reply${resp ? '' : ' empty'}`}>
                      {resp ? `“${resp}”` : 'No phone answer'}
                    </div>
                  </div>
                  <button
                    className={`judge-yes${mark === true ? ' selected' : mark === false ? ' dimmed' : ''}`}
                    aria-pressed={mark === true}
                    onClick={() => send({ t: 'wager:mark', playerId: p.id, correct: true })}
                  >
                    ✓
                  </button>
                  <button
                    className={`judge-no${mark === false ? ' selected' : mark === true ? ' dimmed' : ''}`}
                    aria-pressed={mark === false}
                    onClick={() => send({ t: 'wager:mark', playerId: p.id, correct: false })}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            💰 Score &amp; show results on TV
          </button>
        </>
      )}

      {wagerClue.stage === 'results' && (
        <>
          <div className="status">Results are live on the TV.</div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            Continue to board
          </button>
        </>
      )}
    </div>
  )
}

function WagerClueInput({
  player,
  difficulty,
  round,
  valueMultiplier,
  value,
  ready,
  by,
  powers,
  send,
}: {
  player: Player
  difficulty: number
  round: number
  valueMultiplier: number
  value: number
  ready: boolean
  by?: string
  powers: CluePowers | null
  send: (m: ClientMsg) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const minBet = wagerClueMin(player.score, difficulty, round, valueMultiplier)
  const cap = wagerClueCap(player.score, difficulty, round, valueMultiplier)
  const commit = () => send({ t: 'wager:bet', playerId: player.id, amount: Number(draft) || minBet })

  return (
    <div className="wager-row">
      <div>
        <div className="nm" style={{ fontWeight: 700 }}>
          {player.junior ? '⭐ ' : ''}
          {player.name} <PowerBadges id={player.id} powers={powers} />{' '}
          {ready && <span className="final-pill ready">✓ {by ? by : 'locked'}</span>}
        </div>
        <div className="cap">
          {money(player.score)} · {money(minBet)}–{money(cap)}
        </div>
      </div>
      <input
        type="number"
        inputMode="numeric"
        min={minBet}
        max={cap}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), commit())}
      />
    </div>
  )
}
