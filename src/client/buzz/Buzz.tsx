import { useCallback, useEffect, useRef, useState } from 'react'
import { useGame } from '../lib/useGame.js'
import { formatMembers, money } from '../lib/format.js'
import { useCountdown } from '../lib/useCountdown.js'
import { useWakeLock } from '../lib/useWakeLock.js'
import { useFreezeClock } from '../lib/useFreezeClock.js'
import {
  activeBoard,
  EARLY_BUZZ_FREEZE_MS,
  ROUND_NAMES,
  type PublicState,
} from '../../shared/types.js'
import { playChime } from './chime.js'
import { JoinScreen } from './components/JoinScreen.js'
import { PowerUpTray } from './components/PowerUpTray.js'
import { WagerClueCard } from './components/WagerClueCard.js'
import { DailyDoubleCard } from './components/DailyDoubleCard.js'
import { FinalCard } from './components/FinalCard.js'
import './buzz.css'

const PLAYER_KEY = 'fj.playerId'
const MEMBER_KEY = 'fj.memberName'
const CLIENT_KEY = 'fj.clientId'
const SOUND_KEY = 'fj.buzzSound'

const getClientId = () => {
  try {
    const existing = sessionStorage.getItem(CLIENT_KEY)
    if (existing) return existing
    const id = `c_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`
    sessionStorage.setItem(CLIENT_KEY, id)
    return id
  } catch {
    return `c_${Math.random().toString(36).slice(2, 10)}`
  }
}

export default function Buzz() {
  const [playerId, setPlayerId] = useState(() => localStorage.getItem(PLAYER_KEY) ?? '')
  const [memberName, setMemberName] = useState(() => localStorage.getItem(MEMBER_KEY) ?? '')
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off')
  const [clientId] = useState(getClientId)
  const [shakeTick, setShakeTick] = useState(0)
  const audioRef = useRef<AudioContext | null>(null)
  const prevWinnerRef = useRef<string | null>(null)
  const prevFreezeRef = useRef<number>(0)
  const lastLocalFreezeRef = useRef<number>(0)

  const selectPlayer = useCallback((id: string) => {
    setPlayerId(id)
    if (id) localStorage.setItem(PLAYER_KEY, id)
    else localStorage.removeItem(PLAYER_KEY)
  }, [])

  const updateMemberName = useCallback((value: string) => {
    setMemberName(value)
    if (value.trim()) localStorage.setItem(MEMBER_KEY, value)
    else localStorage.removeItem(MEMBER_KEY)
  }, [])

  const { state, onlineIds, onlineMembers, serverOffset, status, error, send } =
    useGame<PublicState>('player', '', selectPlayer)
  const countdown = useCountdown(state?.timerEndsAt, state?.timerDurationMs, undefined, serverOffset)
  const isTeams = !!state?.teamMode

  // Keep the server aware of which player/team this phone is using (including on reconnect).
  useEffect(() => {
    if (status !== 'open') return
    send({
      t: 'player:claim',
      playerId: playerId || null,
      memberName: isTeams ? memberName.trim() : '',
    })
  }, [status, playerId, memberName, isTeams, send])

  // Keep the phone screen awake so nobody misses a buzz while reading the TV.
  useWakeLock()

  const ensureAudio = useCallback(() => {
    if (!soundOn) return null
    if (!audioRef.current && typeof AudioContext !== 'undefined') {
      audioRef.current = new AudioContext()
    }
    return audioRef.current
  }, [soundOn])

  const me = state?.players.find((p) => p.id === playerId) ?? null
  const winnerId = state?.buzzer?.winnerId ?? null
  const winnerClientId = state?.buzzer?.winnerClientId ?? null
  const frozenUntil = me ? (state?.buzzer?.frozenUntil?.[me.id] ?? 0) : 0
  const frozenBy = me && isTeams ? (state?.buzzer?.frozenBy?.[me.id] ?? null) : null

  // Tick smoothly while frozen so the button unlocks the instant the 1s penalty expires.
  const freezeNow = useFreezeClock(frozenUntil, serverOffset)

  // Notify teammates with a shake/haptic when anyone on the team triggers a freeze.
  useEffect(() => {
    if (frozenUntil > prevFreezeRef.current && frozenUntil > Date.now() + serverOffset) {
      if (Date.now() - lastLocalFreezeRef.current > 400) {
        setShakeTick((t) => t + 1)
        if (soundOn) playChime(audioRef.current, 'freeze')
        navigator.vibrate?.([25, 35, 25])
      }
    }
    prevFreezeRef.current = frozenUntil
  }, [frozenUntil, serverOffset, soundOn])

  // Celebrate with a chime + vibration the moment the server confirms you (or your team) won the buzz.
  useEffect(() => {
    if (winnerId && winnerId === me?.id && prevWinnerRef.current !== me.id) {
      const iWon = !isTeams || !winnerClientId || winnerClientId === clientId
      if (iWon) {
        if (soundOn) playChime(audioRef.current, 'win')
        navigator.vibrate?.([40, 30, 60])
      } else {
        navigator.vibrate?.(25)
      }
    }
    prevWinnerRef.current = winnerId
  }, [winnerId, winnerClientId, me?.id, isTeams, clientId, soundOn])

  if (!state) {
    return (
      <div className="buzz-shell">
        <div className="join-screen">
          <h1>Family Jeopardy</h1>
          <p className="muted">{status === 'open' ? 'Loading game…' : 'Connecting to the game server…'}</p>
        </div>
      </div>
    )
  }

  if (!me) {
    return (
      <JoinScreen
        players={state.players}
        isTeams={isTeams}
        memberName={memberName}
        onlineIds={onlineIds}
        onlineMembers={onlineMembers}
        error={error}
        onUpdateMemberName={updateMemberName}
        onSelectPlayer={selectPlayer}
        onEnsureAudio={ensureAudio}
        send={send}
      />
    )
  }

  const board = activeBoard(state)
  const active = state.active ? board[state.active.cat]?.clues[state.active.clue] : null
  const activeCategory = state.active ? board[state.active.cat]?.title : null
  const buzzer = state.buzzer
  const dd = state.dailyDouble
  const ddPlayer = dd?.playerId ? state.players.find((p) => p.id === dd.playerId) ?? null : null
  const winner = winnerId ? state.players.find((p) => p.id === winnerId) ?? null : null
  const picker = state.pickerId ? state.players.find((p) => p.id === state.pickerId) ?? null : null
  const isMyPick = !active && !state.final && state.phase === 'board' && state.pickerId === me.id
  const lockedOut = !!buzzer?.lockedOut.includes(me.id)
  const isSkipped = !!state.cluePowers?.skipped.includes(me.id)
  const isHalved = !!state.cluePowers?.halved.includes(me.id)
  const classicPowersOn = state.settings?.classicPowerUps ?? true
  const freezeEnabled = state.settings?.earlyBuzzFreeze ?? true
  const freezeMs = state.settings?.freezeMs ?? EARLY_BUZZ_FREEZE_MS
  const freezeRemainingMs = freezeEnabled ? Math.max(0, frozenUntil - (freezeNow + serverOffset)) : 0
  const isFrozen = freezeRemainingMs > 0
  const myMembers = onlineMembers[me.id] ?? []
  const myMembersText = formatMembers(myMembers)

  type Mode =
    | 'idle'
    | 'picking'
    | 'locked'
    | 'frozen'
    | 'skipped'
    | 'open'
    | 'winner'
    | 'teammate'
    | 'other'
    | 'lockedOut'
    | 'timeUp'
    | 'revealed'
  let mode: Mode = isMyPick ? 'picking' : 'idle'
  if (active && state.revealedAnswer) {
    mode = 'revealed'
  } else if (active && isSkipped) {
    mode = 'skipped'
  } else if (active && buzzer) {
    if (winnerId === me.id) {
      mode = isTeams && winnerClientId && winnerClientId !== clientId ? 'teammate' : 'winner'
    } else if (winnerId) mode = 'other'
    else if (lockedOut) mode = 'lockedOut'
    else if (!buzzer.open && countdown.active && countdown.expired) mode = 'timeUp'
    else if (isFrozen) mode = 'frozen'
    else if (buzzer.open) mode = 'open'
    else mode = 'locked'
  }

  const canTap = mode === 'open' || (freezeEnabled && (mode === 'locked' || mode === 'frozen'))

  const playTapSound = () => {
    const ctx = ensureAudio()
    if (soundOn) playChime(ctx, 'tap')
    navigator.vibrate?.(30)
  }

  const handleBuzz = () => {
    if (!canTap) return
    const ctx = ensureAudio()
    if (mode === 'open') {
      if (soundOn) playChime(ctx, 'tap')
      navigator.vibrate?.(35)
    } else {
      // Early tap (or mashing while frozen) triggers/resets the 1s freeze penalty.
      lastLocalFreezeRef.current = Date.now()
      setShakeTick((t) => t + 1)
      if (soundOn) playChime(ctx, 'freeze')
      navigator.vibrate?.([25, 35, 25])
    }
    send({
      t: 'buzz',
      playerId: me.id,
      by: isTeams ? memberName.trim() || undefined : undefined,
      clientId,
    })
  }

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
    if (next && typeof AudioContext !== 'undefined' && !audioRef.current) {
      audioRef.current = new AudioContext()
    }
  }

  const freezeSecs = (freezeRemainingMs / 1000).toFixed(1)
  const freezeRatio = Math.max(0, Math.min(1, freezeRemainingMs / freezeMs))
  const freezeCfgLabel = `${(freezeMs / 1000).toFixed(freezeMs % 1000 === 0 ? 0 : 1)}s`

  const buttonLabel: Record<Mode, { main: string; sub: string }> = {
    idle: {
      main: 'READY',
      sub:
        state.phase === 'lobby'
          ? 'Waiting for the host to start'
          : state.phase === 'roundEnd'
            ? `Up next: ${ROUND_NAMES[state.round + 1] ?? 'Final Jeopardy'}`
            : picker
              ? `${picker.name} is picking next`
              : 'Waiting for the next clue',
    },
    picking: {
      main: isTeams ? "TEAM'S PICK!" : 'YOUR PICK!',
      sub: isTeams ? 'Your team chooses the next category & value' : 'Choose the next category & value',
    },
    locked: {
      main: 'WAIT',
      sub: freezeEnabled
        ? isTeams
          ? `Early tap freezes your team (${freezeCfgLabel})`
          : `Early tap freezes you (${freezeCfgLabel})`
        : 'Host will open buzzers after reading',
    },
    frozen: {
      main: 'FROZEN!',
      sub: frozenBy
        ? `${frozenBy} buzzed early · ${freezeSecs}s`
        : `Too early! Wait ${freezeSecs}s`,
    },
    skipped: {
      main: '🧊 FROZEN OUT',
      sub: 'Sitting out this clue — safe next clue!',
    },
    open: {
      main: 'BUZZ!',
      sub: `${isTeams ? `Tap to buzz for ${me.name}` : 'Tap now to answer'}${countdown.active ? ` · ${countdown.secondsLeft}s` : ''}`,
    },
    winner: { main: "YOU'RE IN!", sub: isTeams ? `Give the answer for ${me.name}!` : 'Give your answer!' },
    teammate: {
      main: "TEAM'S IN!",
      sub: buzzer?.winnerBy ? `${buzzer.winnerBy} buzzed in for ${me.name}!` : `A teammate buzzed in for ${me.name}!`,
    },
    other: {
      main: winner?.name ?? 'BUZZED',
      sub: buzzer?.winnerBy
        ? `${buzzer.winnerBy} buzzed in — stand by for a steal`
        : 'Buzzed in — stand by for a steal',
    },
    lockedOut: {
      main: 'LOCKED',
      sub: isTeams ? 'Your team already tried this clue' : 'Already answered this clue',
    },
    timeUp: {
      main: "TIME'S UP",
      sub: 'Host will reveal the answer',
    },
    revealed: { main: 'ANSWER', sub: 'Host will return to the board' },
  }

  return (
    <div className={`buzz-shell mode-${mode}`}>
      <header className="top-bar">
        <div className="me">
          <div className="nm">
            <span className={`conn-dot${status === 'open' ? ' live' : ''}`} />
            <span className="nm-text">{me.name}</span>
            {me.junior && <span className="jr-tag">⭐ JR</span>}
            {isTeams && memberName.trim() && <span className="me-tag">{memberName.trim()}</span>}
          </div>
          <div className={`sc${me.score < 0 ? ' neg' : ''}`}>{money(me.score)}</div>
        </div>
        <div className="top-actions">
          <button
            className="icon-btn"
            aria-label={soundOn ? 'Mute buzzer sound' : 'Unmute buzzer sound'}
            onClick={toggleSound}
          >
            {soundOn ? '🔊' : '🔇'}
          </button>
          <button className="switch-btn" onClick={() => selectPlayer('')}>
            Switch
          </button>
        </div>
      </header>

      {isTeams && (
        <div className="teammates-bar">
          <span>
            👥 {myMembers.length > 0 ? myMembersText : '1 buzzer'}
          </span>
          <span className="teammates-count">
            {myMembers.length} {myMembers.length === 1 ? 'phone' : 'phones'}
          </span>
        </div>
      )}

      {status !== 'open' && <div className="banner-bad">Reconnecting…</div>}
      {error && <div className="banner-bad">{error}</div>}

      {state.final ? (
        <FinalCard
          final={state.final}
          players={state.players}
          me={me}
          teamMode={isTeams}
          memberName={memberName.trim()}
          countdown={countdown}
          send={send}
        />
      ) : active && state.wagerClue ? (
        <WagerClueCard
          wagerClue={state.wagerClue}
          clue={active}
          round={state.round}
          category={activeCategory ?? ''}
          players={state.players}
          me={me}
          powers={state.cluePowers}
          lastSkippedIds={state.lastSkippedIds ?? []}
          myHint={state.myHint ?? null}
          revealedAnswer={state.revealedAnswer}
          teamMode={isTeams}
          memberName={memberName.trim()}
          countdown={countdown}
          onPlaySound={playTapSound}
          send={send}
        />
      ) : active && dd ? (
        <DailyDoubleCard
          dd={dd}
          ddPlayer={ddPlayer}
          me={me}
          teamMode={isTeams}
          round={state.round}
          category={activeCategory ?? ''}
          prompt={active.prompt}
          revealedAnswer={state.revealedAnswer}
          myHint={state.myHint ?? null}
          powers={state.cluePowers}
          players={state.players}
          lastSkippedIds={state.lastSkippedIds ?? []}
          powersEnabled={classicPowersOn}
          onPlaySound={playTapSound}
          send={send}
        />
      ) : (
        <main className="stage">
          {active ? (
            <div className="clue-box">
              <div className="clue-meta">
                {activeCategory} — ${active.value}
              </div>
              <div className="clue-prompt">{active.prompt}</div>
              {state.myHint && (
                <div className="hint-banner">
                  <div className="hint-label">💡 Private Hint</div>
                  <div className="hint-pattern">{state.myHint}</div>
                </div>
              )}
              {isHalved && !state.revealedAnswer && (
                <div className="sabotage-note">✂️ Someone cut your payout in HALF on this clue!</div>
              )}
              {state.revealedAnswer && (
                <div className="clue-reveal">{state.revealedAnswer}</div>
              )}
              {countdown.active && (
                <div className={`mini-timer${countdown.secondsLeft <= 3 ? ' urgent' : ''}`}>
                  <div className="mini-timer-bar" style={{ width: `${countdown.ratio * 100}%` }} />
                </div>
              )}
            </div>
          ) : (
            <div className="board-status">
              {state.phase === 'done'
                ? 'Boards complete — Final Jeopardy is next'
                : state.round > 0
                  ? ROUND_NAMES[state.round]
                  : state.gameMode === 'wager'
                    ? '🎰 Wager Mode'
                    : 'Family Jeopardy'}
            </div>
          )}

          {active && classicPowersOn && !state.revealedAnswer && !isSkipped && (
            <PowerUpTray
              me={me}
              players={state.players}
              powers={state.cluePowers}
              lastSkippedIds={state.lastSkippedIds ?? []}
              phase={winnerId ? 'classic-buzzed' : 'classic-open'}
              lockedOut={lockedOut}
              ddPlayerId={null}
              onPlaySound={playTapSound}
              send={send}
            />
          )}

          <div className="pad-wrap">
            <div className="buzzer-bezel">
              <button
                key={mode === 'frozen' ? `frozen-${shakeTick}` : 'pad'}
                type="button"
                className={`buzz-pad ${mode}`}
                disabled={!canTap}
                onPointerDown={(e) => {
                  if (!canTap) return
                  e.preventDefault()
                  handleBuzz()
                }}
              >
                <span className="pad-main">{mode === 'frozen' ? '❄️ FROZEN' : buttonLabel[mode].main}</span>
                <span className="pad-sub">{buttonLabel[mode].sub}</span>
                {mode === 'frozen' && (
                  <span className="freeze-track" aria-hidden="true">
                    <span className="freeze-fill" style={{ width: `${freezeRatio * 100}%` }} />
                  </span>
                )}
              </button>
            </div>
          </div>
        </main>
      )}
    </div>
  )
}
