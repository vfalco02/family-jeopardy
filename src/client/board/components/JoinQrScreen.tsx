import { useMemo } from 'react'
import { formatMembers } from '../../lib/format.js'
import { qrSvgData } from '../../lib/qr.js'
import type { GameDifficulty } from '../../../shared/types.js'

const DIFF_LABEL: Record<Exclude<GameDifficulty, 'all'>, string> = {
  family: '👨‍👩‍👧 Family 10+',
  adult: '🍸 Adult 18+',
  extreme: '🔥 Extreme',
}

export function JoinQrScreen({
  origin,
  mode,
  onMode,
  players,
  teamMode,
  gameMode,
  difficulty = 'all',
  onlineMembers,
  sub,
}: {
  origin: string
  mode: 'buzz' | 'host'
  onMode: (m: 'buzz' | 'host') => void
  players: { id: string; name: string; junior?: boolean }[]
  teamMode: boolean
  gameMode: 'classic' | 'wager'
  difficulty?: GameDifficulty
  onlineMembers: Record<string, string[]>
  sub: string
}) {
  const url = `${origin}/${mode}`
  const qr = useMemo(() => qrSvgData(url), [url])
  const isHost = mode === 'host'

  return (
    <div className="final-screen qr-screen">
      <div className="kicker">
        Family Jeopardy
        {gameMode === 'wager' ? ' · 🎰 Wager Mode' : ''}
        {difficulty !== 'all' ? ` · ${DIFF_LABEL[difficulty]}` : ''}
      </div>
      <div className="qr-layout">
        <div className="qr-col">
          <div className="qr-tabs">
            <button
              type="button"
              className={`qr-tab${!isHost ? ' active' : ''}`}
              onClick={() => onMode('buzz')}
            >
              {teamMode ? '👥 Teams' : '🔔 Players'}
            </button>
            <button
              type="button"
              className={`qr-tab${isHost ? ' active' : ''}`}
              onClick={() => onMode('host')}
            >
              📱 Host
            </button>
          </div>
          <div className={`qr-card${isHost ? ' host-qr' : ''}`} aria-label={`QR code for ${url}`}>
            <svg
              viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label={url}
            >
              <rect x={-4} y={-4} width={qr.size + 8} height={qr.size + 8} fill="#ffffff" />
              <path d={qr.path} fill="#000000" />
            </svg>
          </div>
        </div>

        <div className="qr-info">
          <div className="qr-heading">
            {isHost
              ? 'Scan for host controls'
              : teamMode
                ? 'Scan to join a team & buzz in'
                : 'Scan to set up buzzers'}
          </div>
          <div className="qr-url">{url}</div>
          <div className="qr-roster">
            {isHost ? (
              <div className="qr-roster-label">
                Open on the host phone only — answers are visible there
              </div>
            ) : (
              <>
                <div className="qr-roster-label">
                  {players.length > 0
                    ? `${teamMode ? 'Teams' : 'Players'} joined (${players.length})`
                    : 'Scan with your phone camera'}
                </div>
                {players.length > 0 && (
                  <div className="qr-pills">
                    {players.map((p) => {
                      const memberText = teamMode ? formatMembers(onlineMembers[p.id]) : ''
                      return (
                        <span key={p.id} className="qr-pill">
                          {p.junior ? '⭐ ' : ''}
                          {p.name}
                          {memberText && <span className="qr-pill-sub"> ({memberText})</span>}
                        </span>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
      <div className="sub">{sub}</div>
    </div>
  )
}
