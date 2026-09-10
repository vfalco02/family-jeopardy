import { useEffect, useState } from 'react'
import { useGame } from '../lib/useGame.js'
import { money } from '../lib/format.js'
import type { CatalogEntry, CatalogFinal } from '../../server/bank.js'
import type { ClientMsg } from '../../shared/protocol.js'
import {
  activeBoard,
  ROUND_NAMES,
  wagerCap,
  type FinalRound,
  type GameState,
  type Player,
} from '../../shared/types.js'
import './host.css'

const PIN_KEY = 'fj.hostPin'

export default function Host() {
  const [pin, setPin] = useState(() => localStorage.getItem(PIN_KEY) ?? '')
  const [pinDraft, setPinDraft] = useState('')
  const [name, setName] = useState('')
  const [topics, setTopics] = useState('')
  const [building, setBuilding] = useState(false)
  const { state, catalog, canUndo, status, denyReason, send } = useGame<GameState>('host', pin)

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

  if (building)
    return (
      <BoardBuilder
        catalog={catalog}
        send={send}
        onClose={() => setBuilding(false)}
      />
    )

  const board = activeBoard(state)
  const active = state.active ? board[state.active.cat]?.clues[state.active.clue] : null
  const activeCategory = state.active ? board[state.active.cat]?.title : null

  return (
    <>
      {status !== 'open' && <div className="status bad">Reconnecting…</div>}

      {state.final ? (
        <FinalPanel final={state.final} players={state.players} send={send} canUndo={canUndo} />
      ) : active ? (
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
          <h2>{board.length === 0 ? 'No board yet' : `${ROUND_NAMES[state.round]} — pick a clue`}</h2>
          {board.length === 0 && (
            <div className="status">Tap “Pick categories” below to build a board.</div>
          )}
          <div className="picker">
            {board.map((c, col) => (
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
          {state.phase === 'roundEnd' && (
            <button
              className="advance"
              style={{ width: '100%', marginTop: 12 }}
              onClick={() => send({ t: 'round:next' })}
            >
              Start {ROUND_NAMES[state.round + 1]}
            </button>
          )}
          {state.phase === 'done' && (
            <div className="status">Both rounds are done. Final Jeopardy is below.</div>
          )}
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

      {state.players.length > 0 && (
        // Loud once the boards are done, quiet while a round is still running —
        // it's reachable early on purpose, but shouldn't invite a stray thumb.
        <button
          className={state.phase === 'done' ? 'advance' : 'ghost'}
          style={{ width: '100%', marginTop: 18 }}
          onClick={() =>
            (state.phase === 'done' || confirm('Skip to Final Jeopardy? The rest of the board is left unplayed.')) &&
            send({ t: 'final:start' })
          }
        >
          Start Final Jeopardy
        </button>
      )}

      <h2>New board</h2>
      {state.genError && <div className="status bad">{state.genError}</div>}
      <div className="players">
        <button className="advance" onClick={() => { send({ t: 'catalog:get' }); setBuilding(true) }}>
          Pick categories
        </button>
        <button
          onClick={() => confirm('Deal a board automatically? This replaces the current game.') && send({ t: 'game:new' })}
        >
          Auto-pick for me
        </button>
        <input
          placeholder="Optional: topics, e.g. space, marvel, baseball"
          value={topics}
          onChange={(e) => setTopics(e.target.value)}
        />
        <button
          className="ghost"
          disabled={!!state.generating}
          onClick={() =>
            confirm('Have Claude write a new board? This replaces the current game and takes a minute or two.') &&
            send({ t: 'game:generate', topics })
          }
        >
          {state.generating ?? 'Generate with Claude'}
        </button>
        {state.savedBoards > 0 && (
          <button
            disabled={!!state.generating}
            onClick={() =>
              confirm('Load a pre-generated board? This replaces the current game.') &&
              send({ t: 'game:useSaved' })
            }
          >
            Use a saved board ({state.savedBoards})
          </button>
        )}
      </div>

      <div className="footer">
        <button disabled={!canUndo} onClick={() => send({ t: 'undo' })}>Undo</button>
      </div>
    </>
  )
}

const ADVANCE_LABEL: Record<FinalRound['stage'], string | null> = {
  category: 'Take wagers',
  wagers: 'Reveal the clue',
  clue: 'Pencils down',
  adjudicate: 'Show results',
  results: null,
}

function FinalPanel({
  final,
  players,
  send,
  canUndo,
}: {
  final: FinalRound
  players: Player[]
  send: (m: ClientMsg) => void
  canUndo: boolean
}) {
  const label = ADVANCE_LABEL[final.stage]
  const standings = [...players].sort((a, b) => b.score - a.score)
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
          <h2>Wagers</h2>
          <div className="players">
            {players.map((p) => (
              <WagerInput key={p.id} player={p} value={final.wagers[p.id] ?? 0} send={send} />
            ))}
          </div>
        </>
      )}

      {final.stage === 'clue' && (
        <div className="status">Clue is on the TV. Give them time to write.</div>
      )}

      {final.stage === 'adjudicate' && (
        <>
          <h2>Who got it?</h2>
          <div className="award">
            {players.map((p) => {
              const mark = final.marks[p.id]
              return (
                <div className="award-row" key={p.id}>
                  <div className="nm">
                    {p.name}{' '}
                    <span style={{ color: 'var(--muted)', fontWeight: 400 }}>
                      bet {money(final.wagers[p.id] ?? 0)}
                    </span>
                  </div>
                  <button
                    className={`yes${mark === true ? ' marked-yes' : ''}`}
                    onClick={() => send({ t: 'final:mark', playerId: p.id, correct: true })}
                  >
                    ✓
                  </button>
                  <button
                    className={`no${mark === false ? ' marked-no' : ''}`}
                    onClick={() => send({ t: 'final:mark', playerId: p.id, correct: false })}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
          </div>
          <div className="status">Anyone left unmarked simply doesn't move.</div>
        </>
      )}

      {final.stage === 'results' && (
        <>
          <h2>Final standings</h2>
          <div className="stand">
            {standings.map((p) => (
              <div className={`row${p.score === top ? ' winner' : ''}`} key={p.id}>
                <span style={{ fontWeight: 700 }}>{p.name}</span>
                <span style={{ color: 'var(--muted)', fontSize: 13 }}>
                  {final.marks[p.id] === true ? '+' : final.marks[p.id] === false ? '−' : '±'}
                  {money(final.wagers[p.id] ?? 0).replace('-', '')}
                </span>
                <span className={`tot${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
              </div>
            ))}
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
            className="ghost"
            onClick={() => confirm('Start a new game? Scores reset to zero.') && send({ t: 'game:new' })}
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
  send,
}: {
  player: Player
  value: number
  send: (m: ClientMsg) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => send({ t: 'final:wager', playerId: player.id, amount: Number(draft) || 0 })

  return (
    <div className="wager-row">
      <div>
        <div className="nm" style={{ fontWeight: 700 }}>{player.name}</div>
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

/**
 * The host chooses six categories per round from the bank. Anything already
 * played is dimmed and badged rather than hidden — repeating a category on
 * purpose is a reasonable thing to want.
 */
function BoardBuilder({
  catalog,
  send,
  onClose,
}: {
  catalog: { categories: CatalogEntry[]; finals: CatalogFinal[] } | null
  send: (m: ClientMsg) => void
  onClose: () => void
}) {
  const [r1, setR1] = useState<string[]>([])
  const [r2, setR2] = useState<string[]>([])
  const [finalAnswer, setFinalAnswer] = useState<string | null>(null)

  if (!catalog) return <div className="status">Loading the clue bank…</div>

  const toggle = (list: string[], set: (v: string[]) => void, title: string) =>
    set(list.includes(title) ? list.filter((t) => t !== title) : list.length < 6 ? [...list, title] : list)

  const tier = (n: 1 | 2) => catalog.categories.filter((c) => c.tier === n)
  const ready = r1.length === 6 && r2.length === 6

  const section = (label: string, n: 1 | 2, list: string[], set: (v: string[]) => void) => (
    <>
      <div className="build-head">
        <h2 style={{ margin: '18px 0 8px' }}>{label}</h2>
        <span className={`count${list.length === 6 ? ' done' : ''}`}>{list.length} of 6</span>
      </div>
      <div className="chips">
        {tier(n).map((c) => {
          const on = list.includes(c.title)
          return (
            <button
              key={c.title}
              className={`chip${on ? ' on' : ''}${c.plays > 0 && !on ? ' used' : ''}`}
              onClick={() => toggle(list, set, c.title)}
            >
              <span>
                <span className="t">{c.title}</span>
                <br />
                <span className="m">{c.topic}</span>
              </span>
              {on ? (
                <span className="tick">✓</span>
              ) : (
                <span className={`badge ${c.plays > 0 ? 'played' : 'fresh'}`}>
                  {c.plays > 0 ? `played ${c.plays}×` : 'new'}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </>
  )

  return (
    <>
      <div className="build-head">
        <h2 style={{ margin: '12px 0 0' }}>Build a board</h2>
        <button className="tiny ghost" onClick={onClose}>Cancel</button>
      </div>

      {section('Round 1', 1, r1, setR1)}
      {section('Double Jeopardy', 2, r2, setR2)}

      <div className="build-head">
        <h2 style={{ margin: '18px 0 8px' }}>Final Jeopardy</h2>
        <span className="count">{finalAnswer ? 'chosen' : 'least played'}</span>
      </div>
      <div className="chips">
        {catalog.finals.map((f) => {
          const on = finalAnswer === f.answer
          return (
            <button
              key={f.answer}
              className={`chip${on ? ' on' : ''}${f.plays > 0 && !on ? ' used' : ''}`}
              onClick={() => setFinalAnswer(on ? null : f.answer)}
            >
              <span className="t">{f.category}</span>
              {on ? (
                <span className="tick">✓</span>
              ) : (
                <span className={`badge ${f.plays > 0 ? 'played' : 'fresh'}`}>
                  {f.plays > 0 ? `played ${f.plays}×` : 'new'}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="build-actions">
        <button
          className="advance"
          disabled={!ready}
          onClick={() => {
            send({ t: 'game:build', round1: r1, round2: r2, finalAnswer })
            onClose()
          }}
        >
          {ready ? 'Start this board' : `Pick ${12 - r1.length - r2.length} more categor${12 - r1.length - r2.length === 1 ? 'y' : 'ies'}`}
        </button>
        <button
          className="ghost"
          onClick={() =>
            confirm('Clear every "played" mark in the bank? Categories will all show as new again.') &&
            send({ t: 'bank:reset' })
          }
        >
          Reset played marks
        </button>
      </div>
    </>
  )
}
