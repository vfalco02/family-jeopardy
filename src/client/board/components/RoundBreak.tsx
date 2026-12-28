import { money } from '../../lib/format.js'
import { ROUND_NAMES, type PublicState } from '../../../shared/types.js'

export function RoundBreak({ state }: { state: PublicState }) {
  const standings = [...state.players].sort((a, b) => b.score - a.score)
  return (
    <div className="final-screen">
      <div className="kicker">End of {ROUND_NAMES[state.round]}</div>
      <div className="body">
        <div className="category">{ROUND_NAMES[state.round + 1] ?? 'Final Jeopardy'} is next</div>
        <div className={`results${standings.length > 5 ? ' two-col' : ''}`}>
          {standings.map((p) => (
            <div key={p.id} className="row">
              <span>{p.name}</span>
              <span />
              <span />
              <span className={`total${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="sub">Waiting on the host</div>
    </div>
  )
}
