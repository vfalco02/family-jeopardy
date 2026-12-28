import { money } from '../../lib/format.js'
import { COL_COLORS } from '../../lib/palette.js'
import type { Countdown } from '../../lib/useCountdown.js'
import type { PublicFinal } from '../../../shared/types.js'
import { TimerBar } from './TimerBar.js'

const CONFETTI_PIECES = Array.from({ length: 40 }, (_, i) => ({
  id: i,
  left: `${(i * 2.5 + (i % 5) * 1.1) % 98}%`,
  delay: `${(i % 9) * 0.22}s`,
  duration: `${3.0 + (i % 5) * 0.55}s`,
  color: COL_COLORS[i % COL_COLORS.length]!,
}))

export function ConfettiBurst() {
  return (
    <div className="confetti" aria-hidden="true">
      {CONFETTI_PIECES.map((c) => (
        <span
          key={c.id}
          className="confetti-bit"
          style={{
            left: c.left,
            background: c.color,
            animationDelay: c.delay,
            animationDuration: c.duration,
          }}
        />
      ))}
    </div>
  )
}

export function FinalScreen({
  final,
  players,
  countdown,
}: {
  final: PublicFinal
  players: { id: string; name: string; score: number }[]
  countdown: Countdown
}) {
  const sub = {
    category: 'Make your wagers',
    wagers: 'Locking in wagers…',
    clue: 'Listen to the host…',
    writing: 'Write down your response',
    adjudicate: final.spotlightId ? 'Final Jeopardy reveal' : 'Pencils down',
    results: '',
  }[final.stage]

  if (final.stage === 'results') {
    // Scores are already settled by the time this renders, so the top row wins.
    const standings = [...players].sort((a, b) => b.score - a.score)
    const top = standings[0]?.score
    const winners = standings.filter((p) => p.score === top).map((p) => p.name)
    return (
      <div className="final-screen results-screen">
        <ConfettiBurst />
        <div className="kicker">🏆 Final Jeopardy · Champion{winners.length > 1 ? 's' : ''}: {winners.join(' & ')}</div>
        <div className="body">
          <div className="solution">{final.answer}</div>
          <div className={`results${standings.length > 5 ? ' two-col' : ''}`}>
            {standings.map((p) => {
              const mark = final.marks[p.id]
              const resp = final.responses[p.id]
              return (
                <div key={p.id} className={`row${p.score === top ? ' winner' : ''}`}>
                  <div className="who">
                    <div>{p.score === top ? '🏆 ' : ''}{p.name}</div>
                    {resp && <div className="reply">“{resp}”</div>}
                  </div>
                  <span className="wager">{money(final.wagers[p.id] ?? 0)}</span>
                  <span className={`mark ${mark === true ? 'ok' : mark === false ? 'bad' : ''}`}>
                    {mark === true ? '✓' : mark === false ? '✕' : '—'}
                  </span>
                  <span className={`total${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              )
            })}
          </div>
        </div>
        <div className="sub">Congratulations!</div>
      </div>
    )
  }

  if (final.stage === 'adjudicate' && (final.spotlightId || final.answer)) {
    const spotlight = final.spotlightId
      ? players.find((p) => p.id === final.spotlightId) ?? null
      : null
    const revealedList = (final.revealedIds ?? [])
      .map((id) => players.find((p) => p.id === id))
      .filter((p): p is { id: string; name: string; score: number } => !!p)
    const spotResp = spotlight ? final.responses[spotlight.id] : undefined
    const spotMark = spotlight ? final.marks[spotlight.id] : undefined
    const spotWager = spotlight ? final.wagers[spotlight.id] : undefined
    const spotNewTotal =
      spotlight && spotMark !== undefined && spotWager !== undefined
        ? spotlight.score + (spotMark ? spotWager : -spotWager)
        : null

    return (
      <div className="final-screen">
        <div className="kicker">Final Jeopardy · {final.category}</div>
        <div className="body">
          {final.answer && <div className="solution">{final.answer}</div>}

          {spotlight ? (
            <div
              key={spotlight.id}
              className={`fj-spotlight${spotMark === true ? ' ok' : spotMark === false ? ' bad' : ''}`}
            >
              <div className="fj-spot-head">
                <span className="fj-spot-name">{spotlight.name}</span>
                <span className="fj-spot-start">Entered with {money(spotlight.score)}</span>
              </div>
              <div className={`fj-spot-resp${spotResp ? '' : ' empty'}`}>
                {spotResp ? `“${spotResp}”` : 'No response submitted'}
              </div>
              {spotMark !== undefined && spotWager !== undefined && spotNewTotal !== null ? (
                <div className="fj-spot-verdict">
                  <span className={`fj-spot-badge ${spotMark ? 'ok' : 'bad'}`}>
                    {spotMark ? '✓ CORRECT' : '✕ WRONG'} · {spotMark ? '+' : '−'}
                    {money(spotWager).replace('-', '')}
                  </span>
                  <span className={`fj-spot-total${spotNewTotal < 0 ? ' neg' : ''}`}>
                    {money(spotNewTotal)}
                  </span>
                </div>
              ) : (
                <div className="fj-spot-wait">Waiting on host verdict…</div>
              )}
            </div>
          ) : (
            final.prompt && <div className="prompt">{final.prompt}</div>
          )}

          {revealedList.length > 1 && (
            <div className="fj-revealed-strip">
              {revealedList.map((p) => {
                const m = final.marks[p.id]
                const w = final.wagers[p.id]
                const tot = m !== undefined && w !== undefined ? p.score + (m ? w : -w) : p.score
                return (
                  <span
                    key={p.id}
                    className={`fj-rev-pill${p.id === spotlight?.id ? ' active' : ''}${m === true ? ' ok' : m === false ? ' bad' : ''}`}
                  >
                    {p.name} · {money(tot)} {m === true ? '✓' : m === false ? '✕' : ''}
                  </span>
                )
              })}
            </div>
          )}
        </div>
        <div className="sub">{sub}</div>
      </div>
    )
  }

  const readySet =
    final.stage === 'wagers'
      ? new Set(final.wagerReady)
      : final.stage === 'writing'
        ? new Set(final.responseReady)
        : null

  return (
    <div className="final-screen">
      <div className="kicker">Final Jeopardy</div>
      <div className="body">
        {final.prompt ? (
          <div className="prompt">{final.prompt}</div>
        ) : (
          <div className="category">{final.category}</div>
        )}
        {final.stage === 'writing' && countdown.active && <TimerBar countdown={countdown} />}
        {readySet && players.length > 0 && (
          <div className="ready-pills">
            {players.map((p) => {
              const done = readySet.has(p.id)
              return (
                <span key={p.id} className={`ready-pill${done ? ' done' : ''}`}>
                  {p.name} {done ? '✓' : '…'}
                </span>
              )
            })}
          </div>
        )}
      </div>
      <div className="sub">{sub}</div>
    </div>
  )
}
