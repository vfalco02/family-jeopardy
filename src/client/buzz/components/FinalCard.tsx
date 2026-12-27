import { useEffect, useState } from 'react'
import { money } from '../../lib/format.js'
import type { Countdown } from '../../lib/useCountdown.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import { wagerCap, type Player, type PublicFinal } from '../../../shared/types.js'

export function FinalCard({
  final,
  players,
  me,
  teamMode,
  memberName,
  countdown,
  send,
}: {
  final: PublicFinal
  players: Player[]
  me: Player
  teamMode: boolean
  memberName: string
  countdown: Countdown
  send: (m: ClientMsg) => void
}) {
  const cap = wagerCap(me.score)
  const storageKey = `fj.final.${me.id}.${final.category}`

  const readSaved = () => {
    try {
      const raw = sessionStorage.getItem(storageKey)
      return raw
        ? (JSON.parse(raw) as {
            wagerDraft?: string
            lockedWager?: number | null
            answerDraft?: string
            submittedAnswer?: string | null
          })
        : null
    } catch {
      return null
    }
  }

  const [wagerDraft, setWagerDraft] = useState(() => readSaved()?.wagerDraft ?? '')
  const [lockedWager, setLockedWager] = useState<number | null>(() => readSaved()?.lockedWager ?? null)
  const [answerDraft, setAnswerDraft] = useState(() => readSaved()?.answerDraft ?? '')
  const [submittedAnswer, setSubmittedAnswer] = useState<string | null>(
    () => readSaved()?.submittedAnswer ?? null,
  )

  // Reload saved drafts if player or Final Jeopardy category changes.
  useEffect(() => {
    const saved = readSaved()
    setWagerDraft(saved?.wagerDraft ?? '')
    setLockedWager(saved?.lockedWager ?? null)
    setAnswerDraft(saved?.answerDraft ?? '')
    setSubmittedAnswer(saved?.submittedAnswer ?? null)
  }, [storageKey])

  // Persist locally so a Safari refresh mid-Final doesn't wipe what you typed.
  useEffect(() => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ wagerDraft, lockedWager, answerDraft, submittedAnswer }),
      )
    } catch {
      /* ignore storage errors */
    }
  }, [storageKey, wagerDraft, lockedWager, answerDraft, submittedAnswer])

  const wagerReady = final.wagerReady.includes(me.id)
  const responseReady = final.responseReady.includes(me.id)
  const wagerBy = teamMode ? final.wagerBy?.[me.id] : undefined
  const responseBy = teamMode ? final.responseBy?.[me.id] : undefined

  const submitWager = (raw: number) => {
    const clamped = Math.max(0, Math.min(cap, Math.round(Number.isFinite(raw) ? raw : 0)))
    setWagerDraft(String(clamped))
    setLockedWager(clamped)
    send({ t: 'final:wager', playerId: me.id, amount: clamped, by: teamMode ? memberName || undefined : undefined })
  }

  const submitAnswer = () => {
    const trimmed = answerDraft.trim().slice(0, 120)
    if (!trimmed) return
    setSubmittedAnswer(trimmed)
    send({ t: 'final:response', playerId: me.id, text: trimmed, by: teamMode ? memberName || undefined : undefined })
  }

  if (final.stage === 'results') {
    const standings = [...players].sort((a, b) => b.score - a.score)
    const top = standings[0]?.score
    return (
      <main className="stage final-card">
        <div className="kicker">Final Jeopardy</div>
        <div className="final-answer">{final.answer}</div>
        <div className="final-list">
          {standings.map((p) => {
            const resp = final.responses[p.id]
            const mark = final.marks[p.id]
            const wager = final.wagers[p.id] ?? 0
            return (
              <div
                key={p.id}
                className={`final-row${p.score === top ? ' winner' : ''}${p.id === me.id ? ' is-me' : ''}`}
              >
                <div className="final-who">
                  <div className="final-nm">{p.name}</div>
                  {resp && <div className="final-resp">“{resp}”</div>}
                </div>
                <div className="final-right">
                  <span className={`final-bet ${mark === true ? 'ok' : mark === false ? 'bad' : ''}`}>
                    {mark === true ? '✓ +' : mark === false ? '✕ −' : ''}
                    {money(wager).replace('-', '')}
                  </span>
                  <span className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              </div>
            )
          })}
        </div>
      </main>
    )
  }

  return (
    <main className="stage final-card">
      <div className="kicker">Final Jeopardy</div>
      <div className="final-cat">{final.category}</div>

      {final.stage === 'category' && (
        <>
          <div className="final-cap">
            {teamMode ? 'Your team can wager' : 'You can wager'} up to {money(cap)}
          </div>
          <div className="muted">Waiting for the host to open wagers…</div>
        </>
      )}

      {final.stage === 'wagers' && (
        <form
          className="final-form"
          onSubmit={(e) => {
            e.preventDefault()
            submitWager(Number(wagerDraft) || 0)
          }}
        >
          <div className="final-cap">
            {teamMode ? "Enter your team's wager" : 'Enter your wager'} (max {money(cap)})
          </div>
          <div className="quick-bets">
            <button type="button" className="quick-btn" onClick={() => setWagerDraft('0')}>
              $0
            </button>
            <button
              type="button"
              className="quick-btn"
              onClick={() => setWagerDraft(String(Math.floor(cap / 2)))}
            >
              Half ({money(Math.floor(cap / 2))})
            </button>
            <button type="button" className="quick-btn" onClick={() => setWagerDraft(String(cap))}>
              All in ({money(cap)})
            </button>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={cap}
            placeholder="0"
            value={wagerDraft}
            onChange={(e) => setWagerDraft(e.target.value)}
          />
          <button type="submit" className="final-submit">
            {wagerReady ? 'Update wager' : 'Lock in wager'}
          </button>
          {wagerReady && (
            <div className="final-saved">
              ✓ {teamMode ? 'Team wager' : 'Wager'} locked in
              {wagerBy ? ` by ${wagerBy}` : ''}
              {lockedWager !== null ? ` (${money(lockedWager)})` : ''}
            </div>
          )}
          <div className="muted">
            {final.wagerReady.length} of {players.length} {teamMode ? 'teams' : 'players'} ready
          </div>
        </form>
      )}

      {final.stage === 'clue' && (
        <div className="final-form">
          {final.prompt && (
            <div className="clue-box">
              <div className="clue-prompt">{final.prompt}</div>
            </div>
          )}
          <input
            type="text"
            disabled
            placeholder="Waiting for host to finish reading…"
            value=""
            readOnly
          />
          <button type="button" className="final-submit" disabled>
            Answer entry locked
          </button>
          <div className="muted">Listen while the host reads the clue — timer starts soon!</div>
        </div>
      )}

      {final.stage === 'writing' && (
        <form
          className="final-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (countdown.active && countdown.expired) return
            submitAnswer()
          }}
        >
          {final.prompt && (
            <div className="clue-box">
              <div className="clue-prompt">{final.prompt}</div>
              {countdown.active && (
                <div className={`mini-timer${countdown.secondsLeft <= 5 ? ' urgent' : ''}`}>
                  <div className="mini-timer-bar" style={{ width: `${countdown.ratio * 100}%` }} />
                </div>
              )}
            </div>
          )}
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
            value={answerDraft}
            onChange={(e) => setAnswerDraft(e.target.value)}
          />
          <button
            type="submit"
            className="final-submit"
            disabled={!answerDraft.trim() || (countdown.active && countdown.expired)}
          >
            {responseReady ? 'Update answer' : 'Submit answer'}
          </button>
          {responseReady && (
            <div className="final-saved">
              ✓ {teamMode ? 'Team answer' : 'Answer'} submitted
              {responseBy ? ` by ${responseBy}` : ''}
              {submittedAnswer ? `: “${submittedAnswer}”` : ''}
            </div>
          )}
          <div className="muted">
            {final.responseReady.length} of {players.length} {teamMode ? 'team answers' : 'answers'} in
          </div>
        </form>
      )}

      {final.stage === 'adjudicate' && (
        <>
          {final.answer && <div className="final-answer">{final.answer}</div>}
          {final.prompt && (
            <div className="clue-box">
              <div className="clue-prompt">{final.prompt}</div>
            </div>
          )}
          {final.spotlightId && (
            <div className="final-cap">
              📺 Now revealing: {players.find((p) => p.id === final.spotlightId)?.name ?? ''}
            </div>
          )}
          {submittedAnswer && (
            <div className="final-saved">Your answer: “{submittedAnswer}”</div>
          )}
          <div className="muted">Pencils down — watch the TV for reveals!</div>
        </>
      )}
    </main>
  )
}
