import { useState } from 'react'
import { formatMembers, money } from '../../lib/format.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import type { Player } from '../../../shared/types.js'

export function JoinScreen({
  players,
  isTeams,
  memberName,
  onlineIds,
  onlineMembers,
  error,
  onUpdateMemberName,
  onSelectPlayer,
  onEnsureAudio,
  send,
}: {
  players: Player[]
  isTeams: boolean
  memberName: string
  onlineIds: string[]
  onlineMembers: Record<string, string[]>
  error: string | null
  onUpdateMemberName: (value: string) => void
  onSelectPlayer: (id: string) => void
  onEnsureAudio: () => void
  send: (msg: ClientMsg) => void
}) {
  const [nameDraft, setNameDraft] = useState('')

  return (
    <div className="buzz-shell">
      <div className="join-screen">
        <div className="kicker">{isTeams ? 'Team Buzzer' : 'Player Buzzer'}</div>
        <h1>{isTeams ? 'Join a team' : 'Who are you?'}</h1>

        {error && <div className="banner-bad">{error}</div>}

        {isTeams && (
          <div className="member-input-box">
            <label className="join-label" htmlFor="member-name-input">
              Your name (shown when you buzz in)
            </label>
            <input
              id="member-name-input"
              placeholder="Your name (e.g. Alex)"
              maxLength={20}
              value={memberName}
              onChange={(e) => onUpdateMemberName(e.target.value)}
            />
          </div>
        )}

        {players.length > 0 && (
          <div className="pick-list">
            {players.map((p) => {
              const taken = !isTeams && onlineIds.includes(p.id)
              const members = onlineMembers[p.id] ?? []
              const memberText = formatMembers(members)
              return (
                <button
                  key={p.id}
                  className={`pick-btn${taken ? ' taken' : ''}`}
                  onClick={() => {
                    if (
                      taken &&
                      !confirm(`${p.name} is already active on another phone. Take over this slot?`)
                    ) {
                      return
                    }
                    onEnsureAudio()
                    onSelectPlayer(p.id)
                  }}
                >
                  <span className="pick-left">
                    <span className="nm">
                      {p.name}
                      {taken && <span className="in-use">In use</span>}
                    </span>
                    {isTeams && (
                      <span className={`pick-members${memberText ? '' : ' empty'}`}>
                        {memberText ? `👥 ${memberText}` : 'Tap to join team'}
                      </span>
                    )}
                  </span>
                  <span className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </button>
              )
            })}
          </div>
        )}

        {players.length < 8 && (
          <form
            className="join-form"
            onSubmit={(e) => {
              e.preventDefault()
              const trimmed = nameDraft.trim()
              if (!trimmed) return
              onEnsureAudio()
              send({
                t: 'player:join',
                name: trimmed,
                memberName: isTeams ? memberName.trim() : undefined,
              })
              setNameDraft('')
            }}
          >
            <div className="join-label">
              {isTeams
                ? players.length > 0
                  ? 'Or create a new team'
                  : 'Create a team to start'
                : players.length > 0
                  ? 'Or join as a new player'
                  : 'Enter your name to join'}
            </div>
            <div className="join-row">
              <input
                placeholder={isTeams ? 'Team name (e.g. Team Red)' : 'Your name'}
                maxLength={20}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
              />
              <button type="submit" className="join-go">
                Join
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
