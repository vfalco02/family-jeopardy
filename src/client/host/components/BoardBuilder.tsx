import { useState } from 'react'
import type { ClientMsg } from '../../../shared/protocol.js'
import { fillTierCategories } from '../../../shared/rules.js'
import type { CatalogEntry, CatalogFinal } from '../../../shared/types.js'

/**
 * The host chooses six categories per round from the bank. Anything already
 * played is dimmed and badged rather than hidden — repeating a category on
 * purpose is a reasonable thing to want.
 */
export function BoardBuilder({
  catalog,
  r1,
  r2,
  finalAnswer,
  setR1,
  setR2,
  setFinalAnswer,
  onClear,
  onBuild,
  send,
  onClose,
}: {
  catalog: { categories: CatalogEntry[]; finals: CatalogFinal[] } | null
  r1: string[]
  r2: string[]
  finalAnswer: string | null
  setR1: (v: string[] | ((prev: string[]) => string[])) => void
  setR2: (v: string[] | ((prev: string[]) => string[])) => void
  setFinalAnswer: (v: string | null) => void
  onClear: () => void
  onBuild: () => void
  send: (m: ClientMsg) => void
  onClose: () => void
}) {
  const [topicFilter, setTopicFilter] = useState<string>('all')

  if (!catalog) {
    return (
      <>
        <div className="build-head">
          <h2 style={{ margin: '12px 0 0' }}>Build a board</h2>
          <button className="tiny ghost" onClick={onClose}>← Back</button>
        </div>
        <div className="status">Loading the clue bank…</div>
      </>
    )
  }

  const toggle = (list: string[], set: (v: string[]) => void, title: string) =>
    set(list.includes(title) ? list.filter((t) => t !== title) : list.length < 6 ? [...list, title] : list)

  const topics = ['all', ...new Set(catalog.categories.map((c) => c.topic))].sort((a, b) =>
    a === 'all' ? -1 : b === 'all' ? 1 : a.localeCompare(b),
  )

  const tier = (n: 1 | 2) =>
    catalog.categories.filter(
      (c) => c.tier === n && (topicFilter === 'all' || c.topic === topicFilter),
    )
  const pickedCount = r1.length + r2.length
  const remaining = 12 - pickedCount
  const ready = remaining === 0

  const section = (label: string, n: 1 | 2, list: string[], set: (v: string[]) => void) => (
    <>
      <div className="build-head">
        <h2 style={{ margin: '18px 0 8px' }}>{label}</h2>
        <span className={`count${list.length === 6 ? ' done' : ''}`}>{list.length} of 6</span>
      </div>
      <div className="chips">
        {tier(n).map((c) => {
          const on = list.includes(c.title)
          const exhausted = c.freshSets === 0
          const hasReusableSet = c.plays > 0 && c.freshSets > 0
          const metaParts = [c.topic]
          if (hasReusableSet) {
            metaParts.push(`played ${c.plays}×`, `${c.freshClues}/${c.totalClues} new`)
          } else if (c.freshSets > 1) {
            metaParts.push(`${c.freshSets} sets`)
          } else if (exhausted && c.freshClues > 0) {
            metaParts.push(`${c.freshClues}/${c.totalClues} new`)
          }
          return (
            <button
              key={c.title}
              className={`chip${on ? ' on' : ''}${exhausted && !on ? ' used' : ''}`}
              onClick={() => toggle(list, set, c.title)}
            >
              <span>
                <span className="t">{c.title}</span>
                <br />
                <span className="m">{metaParts.join(' · ')}</span>
              </span>
              {on ? (
                <span className="tick">✓</span>
              ) : hasReusableSet ? (
                <span className="badge reusable">
                  {c.freshSets === 1 ? 'new set' : `${c.freshSets} new sets`}
                </span>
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
        <div className="host-topbar-actions">
          {(pickedCount > 0 || finalAnswer !== null) && (
            <button type="button" className="tiny ghost" onClick={onClear}>
              Clear
            </button>
          )}
          <button type="button" className="tiny" onClick={onClose}>
            ← Back
          </button>
        </div>
      </div>
      <div className="status" style={{ padding: '6px 0 0', textAlign: 'left' }}>
        Pick as many categories as you want — any open slots auto-fill when you build. You&apos;ll preview the full board in the lobby before starting the game.
      </div>

      <div className="topic-bar">
        {topics.map((t) => (
          <button
            key={t}
            className={`topic-pill${topicFilter === t ? ' active' : ''}`}
            onClick={() => setTopicFilter(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {section('Round 1', 1, r1, setR1)}
      {section('Double Jeopardy', 2, r2, setR2)}

      <div className="build-head">
        <h2 style={{ margin: '18px 0 8px' }}>Final Jeopardy (optional)</h2>
        <span className="count">{finalAnswer ? 'chosen' : 'auto · least played'}</span>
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
        <button type="button" className="advance" onClick={onBuild}>
          {ready
            ? '📋 Build & preview board'
            : pickedCount === 0
              ? '📋 Build board (auto-fill all 12)'
              : `📋 Build & preview (auto-fill ${remaining} left)`}
        </button>
        <div className="row2">
          <button type="button" onClick={onClose}>
            ← Back (keep picks)
          </button>
          {!ready ? (
            <button
              type="button"
              onClick={() => {
                setR1((prev) => fillTierCategories(catalog.categories, 1, prev))
                setR2((prev) => fillTierCategories(catalog.categories, 2, prev))
              }}
            >
              Preview auto-fill ({remaining})
            </button>
          ) : (
            <button type="button" className="ghost" onClick={onClear}>
              Clear picks
            </button>
          )}
        </div>
        <button
          type="button"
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
