import { useEffect, useState } from 'react'
import { money } from '../../lib/format.js'
import type { Countdown } from '../../lib/useCountdown.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import { wagerCap, type FinalRound, type Player } from '../../../shared/types.js'

const ADVANCE_LABEL: Record<FinalRound['stage'], string | null> = {
  category: 'Take wagers',
  wagers: 'Reveal the clue',
  clue: '⏱️ Start timer & allow answers',
  writing: 'Pencils down',
  adjudicate: 'Show final results',
  results: null,
}

export function FinalPanel({
  final,
  players,
  teamMode,
  timersEnabled,
  countdown,
  send,
  canUndo,
}: {
  final: FinalRound
  players: Player[]
  teamMode: boolean
  timersEnabled: boolean
  countdown: Countdown
  send: (m: ClientMsg) => void
  canUndo: boolean
}) {
  const label =
    final.stage === 'clue' && !timersEnabled ? '🔓 Allow answers' : ADVANCE_LABEL[final.stage]
  const standings = [...players].sort((a, b) => b.score - a.score)
  // Real Jeopardy reveals Final Jeopardy answers lowest-score-first to build suspense!
  const revealOrder = [...players].sort((a, b) => a.score - b.score)
  const revealedIds = final.revealedIds ?? []
  const top = standings[0]?.score

  return (
    <>
      <div className="final-head">
        <div className="kicker">Final Jeopardy</div>
        <div className="cat">{final.category}</div>
      </div>

      <div className="prompt">{final.prompt}</div>
      <div className="answer" style={{ marginTop: 10 }}>
        <div className="label">Answer</div>
        <div className="text">{final.answer}</div>
        {final.acceptable.length > 0 && (
          <div className="alts">also accept: {final.acceptable.join(' · ')}</div>
        )}
      </div>

      {final.stage === 'category' && (
        <div className="status">The TV is showing the category only. Let everyone think.</div>
      )}

      {final.stage === 'wagers' && (
        <>
          <h2>
            Wagers ({final.wagerReady.length}/{players.length} locked in)
          </h2>
          <div className="players">
            {players.map((p) => (
              <WagerInput
                key={p.id}
                player={p}
                value={final.wagers[p.id] ?? 0}
                ready={final.wagerReady.includes(p.id)}
                by={teamMode ? final.wagerBy?.[p.id] : undefined}
                send={send}
              />
            ))}
          </div>
          <div className="status">
            {teamMode
              ? 'Anyone on a team can lock in their wager on their phone, or type them here.'
              : 'Players can lock in wagers on their phones or you can type them here.'}
          </div>
        </>
      )}

      {final.stage === 'clue' && (
        <div className="buzz-panel open" style={{ marginTop: 12 }}>
          <div className="buzz-tag">🔒 Reading clue — phones locked</div>
          <div className="status" style={{ padding: 0, textAlign: 'left' }}>
            Read the clue aloud, then tap below to unlock player phones
            {timersEnabled ? ' and start the countdown timer' : ''}.
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'final:advance' })}
          >
            {label}
          </button>
        </div>
      )}

      {final.stage === 'writing' && (
        <>
          <h2>
            Answers ({Object.keys(final.responses).length}/{players.length} in)
            {countdown.active && (
              <span className="picker-turn">
                {' '}· {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s`}
              </span>
            )}
          </h2>
          <div className="players">
            {players.map((p) => {
              const submitted = p.id in final.responses
              const by = teamMode ? final.responseBy?.[p.id] : undefined
              return (
                <div className="final-status-row" key={p.id}>
                  <span style={{ fontWeight: 700 }}>{p.name}</span>
                  <span className={`final-pill${submitted ? ' ready' : ''}`}>
                    {submitted ? (by ? `✓ ${by}` : '✓ Answered') : 'Typing…'}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="status">Phones are unlocked and the timer is running. Tap “Pencils down” when ready.</div>
        </>
      )}

      {final.stage === 'adjudicate' && (
        <>
          <div className="players" style={{ marginTop: 12 }}>
            <button
              type="button"
              className={final.answerRevealed ? 'toggle-on' : 'advance'}
              disabled={!!final.answerRevealed}
              onClick={() => send({ t: 'final:revealAnswer' })}
            >
              {final.answerRevealed
                ? '✓ Correct answer shown on TV'
                : '📺 Show correct answer on TV'}
            </button>
          </div>

          <h2>
            Reveal &amp; judge ({Object.keys(final.marks).length}/{players.length} marked)
          </h2>
          <div className="award">
            {revealOrder.map((p) => {
              const mark = final.marks[p.id]
              const resp = final.responses[p.id]
              const wager = final.wagers[p.id] ?? 0
              const isSpotlight = final.spotlightId === p.id
              const wasRevealed = revealedIds.includes(p.id)
              const rowClass =
                mark === true ? ' is-yes' : mark === false ? ' is-no' : ''
              return (
                <div
                  className={`award-row final-judge-row${rowClass}${isSpotlight ? ' is-spotlight' : ''}`}
                  key={p.id}
                >
                  <div className="nm">
                    <div className="judge-head">
                      <span>{p.name}</span>
                      <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 13 }}>
                        {money(p.score)}
                      </span>
                      {mark === true ? (
                        <span className="final-pill ready">✓ +{money(wager).replace('-', '')}</span>
                      ) : mark === false ? (
                        <span className="final-pill wrong">✕ −{money(wager).replace('-', '')}</span>
                      ) : (
                        <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 13 }}>
                          bet {money(wager)}
                        </span>
                      )}
                    </div>
                    <div className={`final-reply${resp ? '' : ' empty'}`}>
                      {resp ? `“${resp}”` : 'No phone answer'}
                    </div>
                    <div className="reveal-row">
                      <button
                        type="button"
                        className={`tiny reveal-btn${isSpotlight ? ' on-tv' : wasRevealed ? ' ghost' : ''}`}
                        onClick={() => send({ t: 'final:revealPlayer', playerId: p.id })}
                      >
                        {isSpotlight
                          ? '👁️ On TV now'
                          : wasRevealed
                            ? '↺ Show on TV again'
                            : '📺 Reveal on TV'}
                      </button>
                    </div>
                  </div>
                  <button
                    className={`judge-yes${mark === true ? ' selected' : mark === false ? ' dimmed' : ''}`}
                    aria-pressed={mark === true}
                    onClick={() => send({ t: 'final:mark', playerId: p.id, correct: true })}
                  >
                    ✓
                  </button>
                  <button
                    className={`judge-no${mark === false ? ' selected' : mark === true ? ' dimmed' : ''}`}
                    aria-pressed={mark === false}
                    onClick={() => send({ t: 'final:mark', playerId: p.id, correct: false })}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
          </div>
          <div className="status">
            Ordered lowest score to highest. Reveal each {teamMode ? 'team' : 'player'} on TV and tap ✓ or ✕ to reveal their wager &amp; new total live.
          </div>
        </>
      )}

      {final.stage === 'results' && (
        <>
          <h2>Final standings</h2>
          <div className="stand">
            {standings.map((p) => {
              const resp = final.responses[p.id]
              return (
                <div className={`row${p.score === top ? ' winner' : ''}`} key={p.id}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{p.name}</div>
                    {resp && <div className="final-reply">“{resp}”</div>}
                  </div>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>
                    {final.marks[p.id] === true ? '+' : final.marks[p.id] === false ? '−' : '±'}
                    {money(final.wagers[p.id] ?? 0).replace('-', '')}
                  </span>
                  <span className={`tot${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      <div className="footer">
        {label ? (
          <button className="advance" onClick={() => send({ t: 'final:advance' })}>
            {label}
          </button>
        ) : (
          <button
            className="advance"
            onClick={() =>
              confirm('Start a new game? Scores reset to zero and the TV returns to the lobby.') &&
              send({ t: 'game:lobby' })
            }
          >
            New game
          </button>
        )}
        <button disabled={!canUndo} onClick={() => send({ t: 'undo' })}>
          Undo
        </button>
      </div>
    </>
  )
}

/** Local draft so the server's clamp doesn't fight the host mid-keystroke. */
function WagerInput({
  player,
  value,
  ready,
  by,
  send,
}: {
  player: Player
  value: number
  ready: boolean
  by?: string
  send: (m: ClientMsg) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => send({ t: 'final:wager', playerId: player.id, amount: Number(draft) || 0 })

  return (
    <div className="wager-row">
      <div>
        <div className="nm" style={{ fontWeight: 700 }}>
          {player.name}{' '}
          {ready && <span className="final-pill ready">✓ {by ? by : 'locked'}</span>}
        </div>
        <div className="cap">{money(player.score)} · max {money(wagerCap(player.score))}</div>
      </div>
      <input
        type="number" inputMode="numeric" min={0} max={wagerCap(player.score)}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), commit())}
      />
    </div>
  )
}
