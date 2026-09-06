import { useEffect, useState } from 'react'
import { useGame } from '../lib/useGame.js'
import { money } from '../lib/format.js'
import type { GameState } from '../../shared/types.js'
import './host.css'

const PIN_KEY = 'fj.hostPin'

export default function Host() {
  const [pin, setPin] = useState(() => localStorage.getItem(PIN_KEY) ?? '')
  const [pinDraft, setPinDraft] = useState('')
  const [name, setName] = useState('')
  const { state, canUndo, status, denyReason, send } = useGame<GameState>('host', pin)

  // Keep the screen awake — a host phone that sleeps mid-round is useless.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const acquire = async () => {
      try { lock = await navigator.wakeLock?.request('screen') } catch { /* unsupported or denied */ }
    }
    acquire()
    const onVisible = () => document.visibilityState === 'visible' && acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible); lock?.release() }
  }, [])

  if (status === 'denied') {
    return (
      <div className="gate">
        <h1>Host</h1>
        <p>{denyReason}. Enter the host PIN.</p>
        <input
          type="password" inputMode="numeric" autoFocus placeholder="PIN"
          value={pinDraft} onChange={(e) => setPinDraft(e.target.value)}
        />
        <button onClick={() => { localStorage.setItem(PIN_KEY, pinDraft); setPin(pinDraft) }}>
          Unlock
        </button>
      </div>
    )
  }

  if (!state) return <div className="status">Connecting…</div>

  const active = state.active ? state.categories[state.active.cat]?.clues[state.active.clue] : null
  const activeCategory = state.active ? state.categories[state.active.cat]?.title : null

  return (
    <>
      {status !== 'open' && <div className="status bad">Reconnecting…</div>}

      {active ? (
        <div className="clue-card">
          <div className="meta">{activeCategory} — ${active.value}</div>
          <div className="prompt">{active.prompt}</div>
          <div className="answer">
            <div className="label">Answer</div>
            <div className="text">{active.answer}</div>
            {active.acceptable.length > 0 && (
              <div className="alts">also accept: {active.acceptable.join(' · ')}</div>
            )}
          </div>

          <h2>Who answered?</h2>
          {state.players.length === 0 ? (
            <div className="status">Add players below first.</div>
          ) : (
            <div className="award">
              {state.players.map((p) => (
                <div className="award-row" key={p.id}>
                  <div className="nm">{p.name} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{money(p.score)}</span></div>
                  <button className="yes" onClick={() => send({ t: 'award', playerId: p.id, correct: true })}>✓</button>
                  <button className="no" onClick={() => send({ t: 'award', playerId: p.id, correct: false })}>✕</button>
                </div>
              ))}
            </div>
          )}

          <div className="row2">
            <button onClick={() => send({ t: 'pass' })}>Nobody got it</button>
            <button className="ghost" onClick={() => send({ t: 'clue:close' })}>Back to board</button>
          </div>
          <div className="status">A wrong answer keeps the clue open so someone else can steal it.</div>
        </div>
      ) : (
        <>
          <h2>Pick a clue</h2>
          <div className="picker">
            {state.categories.map((c, col) => (
              <div className="col" key={c.title}>
                <div className="head">{c.title}</div>
                {c.clues.map((q, row) => {
                  const isCursor = state.cursor.cat === col && state.cursor.clue === row
                  return (
                    <button
                      key={row}
                      className={`sq${q.played ? ' played' : ''}${isCursor ? ' cursor' : ''}`}
                      disabled={q.played}
                      onClick={() => {
                        send({ t: 'cursor:set', cat: col, clue: row })
                        send({ t: 'cursor:select' })
                      }}
                    >
                      {q.played ? '—' : `$${q.value}`}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          {state.phase === 'done' && <div className="status">Board cleared. Start a new game below.</div>}
        </>
      )}

      <h2>Players</h2>
      <div className="players">
        {state.players.map((p) => (
          <div className="player-row" key={p.id}>
            <div className="who">
              <div className="nm">{p.name}</div>
              <div className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</div>
            </div>
            <button className="tiny" onClick={() => send({ t: 'score:adjust', id: p.id, delta: -100 })}>−100</button>
            <button className="tiny" onClick={() => send({ t: 'score:adjust', id: p.id, delta: 100 })}>+100</button>
            <button className="tiny ghost" onClick={() => send({ t: 'player:remove', id: p.id })}>✕</button>
          </div>
        ))}
        <form
          className="add"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            send({ t: 'player:add', name })
            setName('')
          }}
        >
          <input placeholder="Add player" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit">Add</button>
        </form>
      </div>

      <div className="footer">
        <button disabled={!canUndo} onClick={() => send({ t: 'undo' })}>Undo</button>
        <button
          className="ghost"
          onClick={() => confirm('Start a new game? Scores reset to zero.') && send({ t: 'game:new' })}
        >
          New game
        </button>
      </div>
    </>
  )
}
