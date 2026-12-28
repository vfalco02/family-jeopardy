import { useEffect, useState } from 'react'
import { money } from '../../lib/format.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import {
  dailyDoubleCap,
  type CluePowers,
  type DailyDoubleState,
  type Player,
} from '../../../shared/types.js'
import { PowerUpTray } from './PowerUpTray.js'

export function DailyDoubleCard({
  dd,
  ddPlayer,
  me,
  teamMode,
  round,
  category,
  prompt,
  revealedAnswer,
  myHint,
  powers,
  players,
  lastSkippedIds,
  powersEnabled,
  onPlaySound,
  send,
}: {
  dd: DailyDoubleState
  ddPlayer: Player | null
  me: Player
  teamMode: boolean
  round: number
  category: string
  prompt: string
  revealedAnswer: string | null
  myHint: string | null
  powers: CluePowers | null
  players: Player[]
  lastSkippedIds: string[]
  powersEnabled: boolean
  onPlaySound: () => void
  send: (m: ClientMsg) => void
}) {
  const isMine = dd.playerId === me.id
  const cap = dailyDoubleCap(me.score, round)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    setDraft('')
  }, [category, dd.playerId])

  const lock = (raw: number) => {
    const clamped = Math.max(0, Math.min(cap, Math.round(Number.isFinite(raw) ? raw : 0)))
    send({ t: 'dd:wager', amount: clamped })
  }

  return (
    <main className="stage final-card">
      <div className="kicker">★ Daily Double ★</div>
      <div className="final-cat">{category}</div>

      {dd.stage === 'wager' ? (
        isMine ? (
          <form
            className="final-form"
            onSubmit={(e) => {
              e.preventDefault()
              lock(Number(draft) || 0)
            }}
          >
            <div className="final-cap">
              {teamMode ? `Your team's wager` : 'Your wager'} (max {money(cap)})
            </div>
            <div className="quick-bets">
              <button
                type="button"
                className="quick-btn"
                onClick={() => setDraft(String(Math.min(200, cap)))}
              >
                $200
              </button>
              <button
                type="button"
                className="quick-btn"
                onClick={() => setDraft(String(Math.floor(cap / 2)))}
              >
                Half ({money(Math.floor(cap / 2))})
              </button>
              <button type="button" className="quick-btn" onClick={() => setDraft(String(cap))}>
                True DD ({money(cap)})
              </button>
            </div>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={cap}
              placeholder="0"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="final-submit">
              Lock in wager &amp; reveal clue
            </button>
            {powersEnabled && (
              <PowerUpTray
                me={me}
                players={players}
                powers={powers}
                lastSkippedIds={lastSkippedIds}
                phase="dd-pre"
                gameMode="classic"
                lockedOut={false}
                ddPlayerId={dd.playerId}
                onPlaySound={onPlaySound}
                send={send}
              />
            )}
          </form>
        ) : (
          <div className="muted">
            {ddPlayer ? `${ddPlayer.name} is making a Daily Double wager…` : 'Daily Double in progress…'}
          </div>
        )
      ) : (
        <>
          <div className="final-cap">
            {isMine
              ? `${teamMode ? "Your team's clue" : 'Your clue'} for ${money(dd.wager)}`
              : `${ddPlayer?.name ?? (teamMode ? 'Team' : 'Player')} for ${money(dd.wager)}`}
          </div>
          <div className="clue-box">
            <div className="clue-prompt">{prompt}</div>
            {myHint && (
              <div className="hint-banner">
                <div className="hint-label">💡 Private Hint</div>
                <div className="hint-pattern">{myHint}</div>
              </div>
            )}
            {revealedAnswer && <div className="clue-reveal">{revealedAnswer}</div>}
          </div>
          {!revealedAnswer && powersEnabled && (
            <PowerUpTray
              me={me}
              players={players}
              powers={powers}
              lastSkippedIds={lastSkippedIds}
              phase="dd-post"
              gameMode="classic"
              lockedOut={!isMine}
              ddPlayerId={dd.playerId}
              onPlaySound={onPlaySound}
              send={send}
            />
          )}
          <div className="muted">
            {revealedAnswer
              ? 'Host will return to the board'
              : isMine
                ? 'Give your answer aloud!'
                : 'No steals on a Daily Double'}
          </div>
        </>
      )}
    </main>
  )
}
