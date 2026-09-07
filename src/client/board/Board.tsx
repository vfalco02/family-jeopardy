import { useEffect } from 'react'
import { useGame } from '../lib/useGame.js'
import { money } from '../lib/format.js'
import type { PublicFinal, PublicState } from '../../shared/types.js'
import './board.css'

export default function Board() {
  const { state, status, send } = useGame<PublicState>('board', '')

  // The Google TV remote arrives as plain arrow keys in a WebView, so we drive
  // our own highlight instead of fighting DOM focus. Same code works on a keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const move = (dx: number, dy: number) => send({ t: 'cursor:move', dx, dy })
      switch (e.key) {
        case 'ArrowLeft': move(-1, 0); break
        case 'ArrowRight': move(1, 0); break
        case 'ArrowUp': move(0, -1); break
        case 'ArrowDown': move(0, 1); break
        case 'Enter': case ' ': send({ t: 'cursor:select' }); break
        case 'Escape': case 'Backspace': send({ t: 'clue:close' }); break
        default: return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [send])

  if (!state) {
    return (
      <div className="overlay">
        <h1>Family Jeopardy</h1>
        <div>{status === 'open' ? 'Loading board…' : 'Connecting to the game server…'}</div>
      </div>
    )
  }

  if (state.final) return <FinalScreen final={state.final} players={state.players} />

  const cols = state.categories.length
  const rows = state.categories[0]?.clues.length ?? 0
  const active = state.active ? state.categories[state.active.cat]?.clues[state.active.clue] : null
  const activeCategory = state.active ? state.categories[state.active.cat]?.title : null

  return (
    <div className="screen">
      <div className="grid" style={{ '--cols': cols, '--rows': rows } as React.CSSProperties}>
        {state.categories.map((c) => (
          <div key={c.title} className="cell category">{c.title}</div>
        ))}
        {Array.from({ length: rows }, (_, row) =>
          state.categories.map((c, col) => {
            const clue = c.clues[row]!
            const isCursor = !state.active && state.cursor.cat === col && state.cursor.clue === row
            return (
              <div
                key={`${col}-${row}`}
                className={`cell value${clue.played ? ' played' : ''}${isCursor ? ' cursor' : ''}`}
                style={{ gridColumn: col + 1, gridRow: row + 2 }}
              >
                {clue.played ? '' : `$${clue.value}`}
              </div>
            )
          }),
        )}
      </div>

      <div className="scores">
        {state.players.length === 0 ? (
          <div className="player empty">Add players on the host phone to start</div>
        ) : (
          state.players.map((p) => (
            <div key={p.id} className="player">
              <div className="name">{p.name}</div>
              <div className={`score${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</div>
            </div>
          ))
        )}
      </div>

      {active && (
        <div className="clue">
          <div className="clue-meta">{activeCategory} — ${active.value}</div>
          <div className="clue-text">{active.prompt}</div>
          <div className="clue-hint">Answer in the form of a question</div>
        </div>
      )}

      {state.phase === 'done' && !active && (
        <div className="overlay">
          <h1>Final Scores</h1>
          <div className="final">
            {[...state.players].sort((a, b) => b.score - a.score).map((p) => (
              <div className="row" key={p.id}><span>{p.name}</span><span>{money(p.score)}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function FinalScreen({
  final,
  players,
}: {
  final: PublicFinal
  players: { id: string; name: string; score: number }[]
}) {
  const sub = {
    category: 'Make your wagers',
    wagers: 'Locking in wagers…',
    clue: 'Write down your response',
    adjudicate: 'Pencils down',
    results: '',
  }[final.stage]

  if (final.stage === 'results') {
    // Scores are already settled by the time this renders, so the top row wins.
    const standings = [...players].sort((a, b) => b.score - a.score)
    const top = standings[0]?.score
    return (
      <div className="final-screen">
        <div className="kicker">Final Jeopardy</div>
        <div className="body">
          <div className="solution">{final.answer}</div>
          <div className="results">
            {standings.map((p) => {
              const mark = final.marks[p.id]
              return (
                <div key={p.id} className={`row${p.score === top ? ' winner' : ''}`}>
                  <span>{p.name}</span>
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
        <div className="sub">Game over</div>
      </div>
    )
  }

  return (
    <div className="final-screen">
      <div className="kicker">Final Jeopardy</div>
      <div className="body">
        {final.prompt ? (
          <div className="prompt">{final.prompt}</div>
        ) : (
          <div className="category">{final.category}</div>
        )}
      </div>
      <div className="sub">{sub}</div>
    </div>
  )
}
