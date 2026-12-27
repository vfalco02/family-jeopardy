import { useEffect, useState } from 'react'
import { money } from '../../lib/format.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import {
  dailyDoubleCap,
  type DailyDoubleState,
  type Player,
} from '../../../shared/types.js'

export function DailyDoubleHostPanel({
  dd,
  ddPlayer,
  players,
  teamMode,
  round,
  category,
  prompt,
  answer,
  acceptable,
  answerRevealed,
  send,
}: {
  dd: DailyDoubleState
  ddPlayer: Player | null
  players: Player[]
  teamMode: boolean
  round: number
  category: string
  prompt: string
  answer: string
  acceptable: string[]
  answerRevealed: boolean
  send: (m: ClientMsg) => void
}) {
  const cap = dailyDoubleCap(ddPlayer?.score ?? 0, round)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    setDraft('')
  }, [category, dd.playerId])

  const lock = () => {
    const amount = Math.max(0, Math.min(cap, Math.round(Number(draft) || 0)))
    send({ t: 'dd:wager', amount })
  }

  return (
    <div className="clue-card">
      <div className="meta" style={{ color: 'var(--yellow)' }}>
        ★ Daily Double — {category}
      </div>

      {dd.stage === 'wager' ? (
        <>
          <div className="buzz-panel won">
            <div className="buzz-tag">
              {teamMode ? 'Which team picked this Daily Double?' : 'Who picked this Daily Double?'}
            </div>
            <div className="dd-players">
              {players.map((p) => (
                <button
                  key={p.id}
                  className={`tiny${p.id === dd.playerId ? ' advance' : ' ghost'}`}
                  onClick={() => send({ t: 'dd:player', playerId: p.id })}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="status" style={{ padding: 0, textAlign: 'left' }}>
              {ddPlayer
                ? `${ddPlayer.name} can wager on ${teamMode ? "any teammate's phone" : 'their phone'} (max ${money(cap)}), or enter it here:`
                : ''}
            </div>
            <div className="add">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={cap}
                placeholder={`Wager (0–${cap})`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && lock()}
              />
              <button className="advance" onClick={lock}>
                Reveal
              </button>
            </div>
          </div>
          <button className="ghost" onClick={() => send({ t: 'clue:close' })}>
            Back to board
          </button>
        </>
      ) : (
        <>
          <div className="prompt">{prompt}</div>
          <div className="answer">
            <div className="label">Answer</div>
            <div className="text">{answer}</div>
            {acceptable.length > 0 && (
              <div className="alts">also accept: {acceptable.join(' · ')}</div>
            )}
          </div>

          {answerRevealed ? (
            <>
              <div className="status">Answer is revealed on the TV.</div>
              <button className="advance" style={{ width: '100%' }} onClick={() => send({ t: 'pass' })}>
                Continue to board
              </button>
            </>
          ) : (
            ddPlayer && (
              <div className="buzz-panel won">
                <div className="buzz-tag">★ Daily Double for {money(dd.wager)}</div>
                <div className="award-row">
                  <div className="nm">
                    {ddPlayer.name}{' '}
                    <span style={{ color: 'var(--muted)', fontWeight: 400 }}>
                      {money(ddPlayer.score)}
                    </span>
                  </div>
                  <button
                    className="yes"
                    onClick={() => send({ t: 'award', playerId: ddPlayer.id, correct: true })}
                  >
                    ✓
                  </button>
                  <button
                    className="no"
                    onClick={() => send({ t: 'award', playerId: ddPlayer.id, correct: false })}
                  >
                    ✕
                  </button>
                </div>
              </div>
            )
          )}
        </>
      )}
    </div>
  )
}
