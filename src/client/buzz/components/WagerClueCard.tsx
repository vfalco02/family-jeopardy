import { useEffect, useState, type CSSProperties } from 'react'
import { money } from '../../lib/format.js'
import type { Countdown } from '../../lib/useCountdown.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import { starsFor } from '../../../shared/rules.js'
import {
  wagerClueCap,
  wagerClueMin,
  wagerSquareCap,
  type CluePowers,
  type Player,
  type PublicWagerClue,
} from '../../../shared/types.js'
import { PowerUpTray } from './PowerUpTray.js'

const chipLabel = (n: number) =>
  n >= 1000 ? `+$${Number.isInteger(n / 1000) ? n / 1000 : (n / 1000).toFixed(1)}K` : `+$${n}`

export function WagerClueCard({
  wagerClue,
  clue,
  round,
  category,
  players,
  me,
  powers,
  lastSkippedIds,
  myHint,
  revealedAnswer,
  teamMode,
  memberName,
  countdown,
  onPlaySound,
  send,
}: {
  wagerClue: PublicWagerClue
  clue: { value: number; prompt: string }
  round: number
  category: string
  players: Player[]
  me: Player
  powers: CluePowers | null
  lastSkippedIds: string[]
  myHint: string | null
  revealedAnswer: string | null
  teamMode: boolean
  memberName: string
  countdown: Countdown
  onPlaySound: () => void
  send: (m: ClientMsg) => void
}) {
  const mult = powers?.valueMultiplier ?? 1
  const tableCap = wagerSquareCap(wagerClue.difficulty, round, mult)
  const minBet = wagerClueMin(me.score, wagerClue.difficulty, round, mult)
  const cap = wagerClueCap(me.score, wagerClue.difficulty, round, mult)
  const cappedByTable = me.score > tableCap
  const isSkipped = !!powers?.skipped.includes(me.id)
  const isHalved = !!powers?.halved.includes(me.id)
  const serverBet = wagerClue.wagers[me.id]
  const serverResp = wagerClue.responses[me.id]
  const wagerReady = wagerClue.wagerReady.includes(me.id)
  const respReady = wagerClue.responseReady.includes(me.id)
  const wagerBy = teamMode ? wagerClue.wagerBy?.[me.id] : undefined
  const respBy = teamMode ? wagerClue.responseBy?.[me.id] : undefined

  const [betAmount, setBetAmount] = useState<number>(() => serverBet ?? 0)
  const [ansDraft, setAnsDraft] = useState(() => serverResp ?? '')

  // Reset drafts whenever a fresh clue opens.
  useEffect(() => {
    setBetAmount(serverBet ?? 0)
    setAnsDraft(serverResp ?? '')
  }, [category, clue.value, wagerClue.difficulty])

  useEffect(() => {
    if (serverBet !== undefined) setBetAmount(serverBet)
  }, [serverBet])

  useEffect(() => {
    setBetAmount((prev) => (prev > cap ? cap : prev))
  }, [cap])

  const addChip = (delta: number) => {
    navigator.vibrate?.(12)
    setBetAmount((prev) => Math.min(cap, prev + delta))
  }

  const submitBet = (raw: number) => {
    const clamped = Math.max(minBet, Math.min(cap, Math.round(raw)))
    setBetAmount(clamped)
    onPlaySound()
    send({
      t: 'wager:bet',
      playerId: me.id,
      amount: clamped,
      by: teamMode ? memberName || undefined : undefined,
    })
  }

  const submitAns = () => {
    const trimmed = ansDraft.trim().slice(0, 120)
    if (!trimmed) return
    send({
      t: 'wager:response',
      playerId: me.id,
      text: trimmed,
      by: teamMode ? memberName || undefined : undefined,
    })
  }

  if (wagerClue.stage === 'results') {
    const skippedSet = new Set(powers?.skipped ?? [])
    const halvedSet = new Set(powers?.halved ?? [])
    const doubledSet = new Set(powers?.doubled ?? [])
    const shieldedSet = new Set(powers?.shielded ?? [])
    return (
      <main className="stage final-card">
        <div className="kicker">🎰 {category} · {starsFor(wagerClue.difficulty)}</div>
        {revealedAnswer && <div className="final-answer">{revealedAnswer}</div>}
        <div className="final-list">
          {players.map((p) => {
            const skip = skippedSet.has(p.id)
            const resp = wagerClue.responses[p.id]
            const mark = wagerClue.marks[p.id]
            const delta = wagerClue.deltas?.[p.id] ?? 0
            const deltaLabel =
              skip
                ? '🧊 Frozen'
                : delta > 0
                  ? `+${money(delta)}`
                  : delta < 0
                    ? `−${money(Math.abs(delta))}`
                    : '$0'
            return (
              <div
                key={p.id}
                className={`final-row${p.id === me.id ? ' is-me' : ''}`}
              >
                <div className="final-who">
                  <div className="final-nm">
                    {p.junior ? '⭐ ' : ''}
                    {p.name}
                    {!skip && doubledSet.has(p.id) ? ' 🔥' : ''}
                    {!skip && shieldedSet.has(p.id) ? ' 🛡️' : ''}
                    {!skip && halvedSet.has(p.id) ? ' ✂️' : ''}
                  </div>
                  {!skip && resp && <div className="final-resp">“{resp}”</div>}
                </div>
                <div className="final-right">
                  <span className={`final-bet ${mark === true ? 'ok' : mark === false ? 'bad' : ''}`}>
                    {deltaLabel}
                  </span>
                  <span className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="muted">Waiting for host to return to the board…</div>
      </main>
    )
  }

  if (isSkipped) {
    return (
      <main className="stage final-card">
        <div className="kicker">🎰 {category} · {starsFor(wagerClue.difficulty)}</div>
        <div className="frozen-card">
          <div className="frozen-big">🧊 FROZEN OUT!</div>
          <div className="muted">
            Someone played Sit Out on {teamMode ? 'your team' : 'you'} for this clue. Watch the TV —
            you&apos;re protected on the next clue!
          </div>
        </div>
      </main>
    )
  }

  const chipDenoms =
    cap <= 500
      ? [50, 100, 200]
      : cap <= 2500
        ? [100, 250, 500, 1000]
        : [100, 500, 1000, 2500]
  const halfAmount = Math.max(minBet, Math.floor(cap / 2))
  const canLock = betAmount >= minBet
  const isUnchangedLock = wagerReady && serverBet === betAmount

  return (
    <main className="stage final-card">
      <div className="kicker">🎰 Wager · {starsFor(wagerClue.difficulty)} · Max {money(tableCap)}</div>
      <div className="final-cat">{category}</div>

      {(mult !== 1 || powers?.swapped) && (
        <div className="clue-mod-badges">
          {mult > 1 && <span className="mod-badge up">📊 +50%</span>}
          {mult < 1 && <span className="mod-badge down">📊 −50%</span>}
          {powers?.swapped && <span className="mod-badge swap">🔄 Swapped</span>}
        </div>
      )}

      {isHalved && (
        <div className="sabotage-note">✂️ Someone cut your wager in HALF on this clue!</div>
      )}

      {wagerClue.stage === 'wager' && (
        <div className="final-form">
          <div className={`bet-display${wagerReady ? ' locked' : ''}`} aria-live="polite">
            <div className="bet-display-label">
              {wagerReady && isUnchangedLock
                ? `✓ ${teamMode ? 'Team bet' : 'Bet'} locked${wagerBy ? ` by ${wagerBy}` : ''}`
                : 'Tap chips to stack your bet'}
            </div>
            <div className="bet-display-amount">{money(betAmount)}</div>
            <div className="bet-display-sub">
              Min {money(minBet)} · Max {money(cap)}
              {me.score < 200
                ? ' (House Stake!)'
                : cappedByTable
                  ? ' (Table cap)'
                  : ''}
            </div>
          </div>

          <div className="chip-grid" style={{ '--chip-cols': chipDenoms.length } as CSSProperties}>
            {chipDenoms.map((amt) => (
              <button
                key={amt}
                type="button"
                className="chip-btn"
                disabled={betAmount >= cap}
                onClick={() => addChip(amt)}
              >
                {chipLabel(amt)}
              </button>
            ))}
          </div>

          <div className="bet-actions">
            <button
              type="button"
              className="bet-act-btn clear"
              disabled={betAmount === 0}
              onClick={() => setBetAmount(0)}
            >
              Clear
            </button>
            <button
              type="button"
              className="bet-act-btn"
              onClick={() => setBetAmount(halfAmount)}
            >
              Half ({money(halfAmount)})
            </button>
            <button
              type="button"
              className="bet-act-btn allin"
              onClick={() => setBetAmount(cap)}
            >
              {cappedByTable ? `Max (${money(cap)})` : `All-In (${money(cap)})`}
            </button>
          </div>

          <button
            type="button"
            className="final-submit"
            disabled={!canLock || isUnchangedLock}
            onClick={() => submitBet(betAmount)}
          >
            {!canLock
              ? `Add at least ${money(minBet)}`
              : isUnchangedLock
                ? `✓ Locked at ${money(betAmount)}`
                : wagerReady
                  ? `Update bet to ${money(betAmount)}`
                  : `Lock in ${money(betAmount)}`}
          </button>
        </div>
      )}

      {wagerClue.stage === 'clue' && (
        <div className="final-form">
          <div className="clue-box">
            <div className="clue-prompt">{clue.prompt}</div>
            {myHint && (
              <div className="hint-banner">
                <div className="hint-label">💡 Private Hint</div>
                <div className="hint-pattern">{myHint}</div>
              </div>
            )}
          </div>
          <input
            type="text"
            disabled
            readOnly
            value=""
            placeholder="Listen to the host — typing opens soon…"
          />
          <button type="button" className="final-submit" disabled>
            Answer entry locked
          </button>
        </div>
      )}

      {wagerClue.stage === 'writing' && (
        <form
          className="final-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (countdown.active && countdown.expired) return
            submitAns()
          }}
        >
          <div className="clue-box">
            <div className="clue-prompt">{clue.prompt}</div>
            {myHint && (
              <div className="hint-banner">
                <div className="hint-label">💡 Private Hint</div>
                <div className="hint-pattern">{myHint}</div>
              </div>
            )}
            {countdown.active && (
              <div className={`mini-timer${countdown.secondsLeft <= 5 ? ' urgent' : ''}`}>
                <div className="mini-timer-bar" style={{ width: `${countdown.ratio * 100}%` }} />
              </div>
            )}
          </div>
          {countdown.active && (
            <div className="final-cap">
              {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s remaining`}
            </div>
          )}
          <input
            type="text"
            maxLength={120}
            autoComplete="off"
            disabled={countdown.active && countdown.expired}
            placeholder={teamMode ? "Type your team's answer…" : 'Type your answer…'}
            value={ansDraft}
            onChange={(e) => setAnsDraft(e.target.value)}
          />
          <button
            type="submit"
            className="final-submit"
            disabled={!ansDraft.trim() || (countdown.active && countdown.expired)}
          >
            {respReady ? 'Update answer' : 'Submit answer'}
          </button>
          {respReady && (
            <div className="final-saved">
              ✓ {teamMode ? 'Team answer' : 'Answer'} submitted
              {respBy ? ` by ${respBy}` : ''}
              {serverResp ? `: “${serverResp}”` : ''}
            </div>
          )}
        </form>
      )}

      {wagerClue.stage === 'judge' && (
        <div className="final-form">
          <div className="clue-box">
            <div className="clue-prompt">{clue.prompt}</div>
          </div>
          {serverResp && <div className="final-saved">Your answer: “{serverResp}”</div>}
          <div className="muted">Pencils down — host is scoring answers…</div>
        </div>
      )}

      {(wagerClue.stage === 'wager' ||
        wagerClue.stage === 'clue' ||
        wagerClue.stage === 'writing') && (
        <PowerUpTray
          me={me}
          players={players}
          powers={powers}
          lastSkippedIds={lastSkippedIds}
          phase={wagerClue.stage === 'wager' ? 'wager-pre' : 'wager-post'}
          gameMode="wager"
          lockedOut={false}
          ddPlayerId={null}
          onPlaySound={onPlaySound}
          send={send}
        />
      )}
    </main>
  )
}
