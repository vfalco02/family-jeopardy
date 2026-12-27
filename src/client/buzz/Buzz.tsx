import { useCallback, useEffect, useRef, useState } from 'react'
import { useGame } from '../lib/useGame.js'
import { formatMembers, money } from '../lib/format.js'
import { useCountdown } from '../lib/useCountdown.js'
import type { ClientMsg } from '../../shared/protocol.js'
import {
  activeBoard,
  dailyDoubleCap,
  EARLY_BUZZ_FREEZE_MS,
  ROUND_NAMES,
  startingPowers,
  wagerCap,
  wagerClueCap,
  wagerClueMin,
  wagerSquareCap,
  type CluePowers,
  type DailyDoubleState,
  type Player,
  type PowerUpKind,
  type PublicFinal,
  type PublicState,
  type PublicWagerClue,
} from '../../shared/types.js'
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

/** Tiny synthesized chime — works offline and needs no audio assets. */
function playChime(ctx: AudioContext | null, kind: 'win' | 'tap' | 'freeze') {
  if (!ctx) return
  try {
    if (ctx.state === 'suspended') void ctx.resume()
    const now = ctx.currentTime
    if (kind === 'freeze') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(195, now)
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.16)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.19)
      return
    }
    const notes = kind === 'win' ? [880, 1174.66] : [660]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + i * 0.08)
      gain.gain.setValueAtTime(0.001, now + i * 0.08)
      gain.gain.exponentialRampToValueAtTime(0.22, now + i * 0.08 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.22)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + i * 0.08)
      osc.stop(now + i * 0.08 + 0.24)
    })
  } catch {
    // AudioContext may be unavailable or blocked.
  }
}

export default function Buzz() {
  const [playerId, setPlayerId] = useState(() => localStorage.getItem(PLAYER_KEY) ?? '')
  const [memberName, setMemberName] = useState(() => localStorage.getItem(MEMBER_KEY) ?? '')
  const [nameDraft, setNameDraft] = useState('')
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem(SOUND_KEY) !== 'off')
  const [clientId] = useState(getClientId)
  const [freezeNow, setFreezeNow] = useState(() => Date.now())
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

  const { state, onlineIds, onlineMembers, serverOffset, status, send } = useGame<PublicState>('player', '', selectPlayer)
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
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock?.request('screen')
      } catch {
        /* unsupported or denied */
      }
    }
    void acquire()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [])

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
  useEffect(() => {
    if (!frozenUntil) return
    const tick = () => setFreezeNow(Date.now())
    tick()
    if (frozenUntil <= Date.now() + serverOffset) return
    const id = setInterval(() => {
      const now = Date.now()
      setFreezeNow(now)
      if (now + serverOffset >= frozenUntil) clearInterval(id)
    }, 50)
    return () => clearInterval(id)
  }, [frozenUntil, serverOffset])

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
      <div className="buzz-shell">
        <div className="join-screen">
          <div className="kicker">{isTeams ? 'Team Buzzer' : 'Player Buzzer'}</div>
          <h1>{isTeams ? 'Join a team' : 'Who are you?'}</h1>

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
                onChange={(e) => updateMemberName(e.target.value)}
              />
            </div>
          )}

          {state.players.length > 0 && (
            <div className="pick-list">
              {state.players.map((p) => {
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
                      ensureAudio()
                      selectPlayer(p.id)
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

          {state.players.length < 8 && (
            <form
              className="join-form"
              onSubmit={(e) => {
                e.preventDefault()
                const trimmed = nameDraft.trim()
                if (!trimmed) return
                ensureAudio()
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
                  ? state.players.length > 0
                    ? 'Or create a new team'
                    : 'Create a team to start'
                  : state.players.length > 0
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
          onPlaySound={() => {
            const ctx = ensureAudio()
            if (soundOn) playChime(ctx, 'tap')
            navigator.vibrate?.(30)
          }}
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
          onPlaySound={() => {
            const ctx = ensureAudio()
            if (soundOn) playChime(ctx, 'tap')
            navigator.vibrate?.(30)
          }}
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
              onPlaySound={() => {
                const ctx = ensureAudio()
                if (soundOn) playChime(ctx, 'tap')
                navigator.vibrate?.(30)
              }}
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

type PowerPhase =
  | 'wager-pre'
  | 'wager-post'
  | 'classic-open'
  | 'classic-buzzed'
  | 'dd-pre'
  | 'dd-post'

const POWER_GUIDE: {
  kind: PowerUpKind
  icon: string
  name: string
  short: string
  help: string
  timingWager: string
  timingClassic: string
  group: 'boost' | 'mischief'
}[] = [
  {
    kind: 'double',
    icon: '🔥',
    name: '2× Double',
    short: 'Double win',
    help: 'Doubles your payout if you get it right (normal risk if you miss).',
    timingWager: 'Before clue reveals',
    timingClassic: 'Before anyone buzzes',
    group: 'boost',
  },
  {
    kind: 'hint',
    icon: '💡',
    name: 'Hint',
    short: 'Letter clue',
    help: 'Privately shows word count & first letters (e.g. H _ _ _  A _ _ _ _) on your phone only.',
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
    group: 'boost',
  },
  {
    kind: 'shield',
    icon: '🛡️',
    name: 'Shield',
    short: '$0 if wrong',
    help: 'Emergency save — lose $0 if your answer is wrong.',
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
    group: 'boost',
  },
  {
    kind: 'skip',
    icon: '🧊',
    name: 'Sit Out',
    short: 'Freeze rival',
    help: "Force an opponent to sit out this clue. Can't hit the same player twice in a row.",
    timingWager: 'Before clue reveals',
    timingClassic: 'Before anyone buzzes',
    group: 'mischief',
  },
  {
    kind: 'halve',
    icon: '✂️',
    name: 'Halve',
    short: 'Cut bet ½',
    help: "Slices an opponent's locked wager (or Classic payout) in half on this clue.",
    timingWager: 'After clue reveals',
    timingClassic: 'Anytime on clue',
    group: 'mischief',
  },
]

function PowerUpTray({
  me,
  players,
  powers,
  lastSkippedIds,
  phase,
  lockedOut,
  ddPlayerId,
  onPlaySound,
  send,
}: {
  me: Player
  players: Player[]
  powers: CluePowers | null
  lastSkippedIds: string[]
  phase: PowerPhase
  lockedOut: boolean
  ddPlayerId: string | null
  onPlaySound: () => void
  send: (m: ClientMsg) => void
}) {
  const [pickingKind, setPickingKind] = useState<'skip' | 'halve' | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  const inv = me.powerUps ?? startingPowers(me.junior)
  const hasHinted = !!powers?.hinted.includes(me.id)
  const hasShield = !!powers?.shielded.includes(me.id)
  const hasDouble = !!powers?.doubled.includes(me.id)
  const opponents = players.filter((p) => p.id !== me.id)
  const showMischief = me.junior || inv.skip > 0 || inv.halve > 0
  const isWager = phase === 'wager-pre' || phase === 'wager-post'

  useEffect(() => {
    setPickingKind(null)
  }, [phase])

  const phaseLockReason = (kind: PowerUpKind): string | null => {
    if (phase === 'wager-pre') {
      if (kind === 'hint' || kind === 'shield' || kind === 'halve') return 'After clue'
      return null
    }
    if (phase === 'wager-post') {
      if (kind === 'double' || kind === 'skip') return 'Before clue'
      return null
    }
    if (phase === 'classic-buzzed') {
      if (kind === 'double' || kind === 'skip') return 'Before buzz'
      return null
    }
    if (phase === 'dd-pre') {
      if (kind === 'skip') return 'Not on DD'
      if (kind !== 'double') return 'After clue'
      return null
    }
    if (phase === 'dd-post') {
      if (kind === 'skip') return 'Not on DD'
      if (kind === 'double') return 'Before clue'
      return null
    }
    return null
  }

  const phaseBanner =
    phase === 'wager-pre'
      ? '🃏 Pre-Clue: 🔥 2× & 🧊 Sit Out'
      : phase === 'wager-post'
        ? '🃏 Post-Clue: 💡 Hint · 🛡️ Shield · ✂️ Halve'
        : phase === 'dd-pre'
          ? '🃏 Pre-Clue: 🔥 2× available'
          : phase === 'dd-post'
            ? '🃏 Post-Clue: 💡 Hint · 🛡️ Shield · ✂️ Halve'
            : phase === 'classic-buzzed'
              ? '🃏 Post-Buzz: 💡 Hint · 🛡️ Shield · ✂️ Halve'
              : '🃏 Power-Up Cards'

  const fire = (kind: PowerUpKind, targetId?: string) => {
    onPlaySound()
    setPickingKind(null)
    send({ t: 'power:use', playerId: me.id, kind, ...(targetId ? { targetId } : {}) })
  }

  const doubleLock = phaseLockReason('double')
  const hintLock = phaseLockReason('hint')
  const shieldLock = phaseLockReason('shield')
  const skipLock = phaseLockReason('skip')
  const halveLock = phaseLockReason('halve')

  return (
    <div className="power-tray">
      <div className="power-header">
        <span className="power-phase">{phaseBanner}</span>
        <button
          type="button"
          className={`power-help-btn${showHelp ? ' open' : ''}`}
          aria-expanded={showHelp}
          onClick={() => setShowHelp((v) => !v)}
        >
          {showHelp ? '✕ Close' : '? Cards'}
        </button>
      </div>

      {showHelp && (
        <div className="power-guide" role="region" aria-label="Power-up card guide">
          {POWER_GUIDE.filter((g) => g.group === 'boost' || showMischief).map((g) => (
            <div key={g.kind} className={`guide-item ${g.group}`}>
              <div className="guide-top">
                <span className="guide-name">
                  {g.icon} {g.name}
                </span>
                <span className="guide-when">{isWager ? g.timingWager : g.timingClassic}</span>
              </div>
              <div className="guide-text">{g.help}</div>
            </div>
          ))}
        </div>
      )}

      <div className="power-row">
        <button
          type="button"
          className={`pwr-btn boost${hasDouble ? ' active' : ''}${!hasDouble && !doubleLock && !lockedOut && inv.double > 0 ? ' ready' : ''}`}
          disabled={hasDouble || !!doubleLock || lockedOut || inv.double <= 0}
          title="Double your payout if you get it right (normal risk on miss)"
          onClick={() => fire('double')}
        >
          <span className="pwr-top">
            <span>🔥 2×</span>
            <span className="pwr-cnt">{hasDouble ? 'ON' : `×${inv.double}`}</span>
          </span>
          <span className="pwr-desc">{hasDouble ? 'Active!' : doubleLock ?? 'Double win'}</span>
        </button>

        <button
          type="button"
          className={`pwr-btn boost${hasHinted ? ' active' : ''}${!hasHinted && !hintLock && !lockedOut && inv.hint > 0 ? ' ready' : ''}`}
          disabled={hasHinted || !!hintLock || lockedOut || inv.hint <= 0}
          title="Privately reveal word count and first letters of the answer"
          onClick={() => fire('hint')}
        >
          <span className="pwr-top">
            <span>💡 Hint</span>
            <span className="pwr-cnt">{hasHinted ? 'ON' : `×${inv.hint}`}</span>
          </span>
          <span className="pwr-desc">{hasHinted ? 'Unlocked' : hintLock ?? 'Letter clue'}</span>
        </button>

        <button
          type="button"
          className={`pwr-btn boost${hasShield ? ' active' : ''}${!hasShield && !shieldLock && !lockedOut && inv.shield > 0 ? ' ready' : ''}`}
          disabled={hasShield || !!shieldLock || lockedOut || inv.shield <= 0}
          title="Lose $0 if your answer is wrong"
          onClick={() => fire('shield')}
        >
          <span className="pwr-top">
            <span>🛡️ Shield</span>
            <span className="pwr-cnt">{hasShield ? 'ON' : `×${inv.shield}`}</span>
          </span>
          <span className="pwr-desc">{hasShield ? 'Protected!' : shieldLock ?? '$0 if wrong'}</span>
        </button>
      </div>

      {showMischief && opponents.length > 0 && (
        <div className="power-row mischief-row">
          <button
            type="button"
            className={`pwr-btn mischief${pickingKind === 'skip' ? ' picking' : ''}${!skipLock && inv.skip > 0 ? ' ready' : ''}`}
            disabled={!!skipLock || inv.skip <= 0}
            title="Force an opponent to sit out this clue"
            onClick={() => setPickingKind((k) => (k === 'skip' ? null : 'skip'))}
          >
            <span className="pwr-top">
              <span>🧊 Sit Out</span>
              <span className="pwr-cnt">×{inv.skip}</span>
            </span>
            <span className="pwr-desc">{skipLock ?? 'Freeze rival'}</span>
          </button>

          <button
            type="button"
            className={`pwr-btn mischief${pickingKind === 'halve' ? ' picking' : ''}${!halveLock && inv.halve > 0 ? ' ready' : ''}`}
            disabled={!!halveLock || inv.halve <= 0}
            title="Cut an opponent's locked bet or payout in half"
            onClick={() => setPickingKind((k) => (k === 'halve' ? null : 'halve'))}
          >
            <span className="pwr-top">
              <span>✂️ Halve</span>
              <span className="pwr-cnt">×{inv.halve}</span>
            </span>
            <span className="pwr-desc">{halveLock ?? 'Cut bet ½'}</span>
          </button>
        </div>
      )}

      {pickingKind && (
        <div className="target-picker">
          <div className="target-head">
            <span>
              {pickingKind === 'skip'
                ? '🧊 Pick who sits out this clue:'
                : '✂️ Pick whose bet/payout to cut in HALF:'}
            </span>
            <button type="button" className="target-cancel" onClick={() => setPickingKind(null)}>
              ✕
            </button>
          </div>
          <div className="target-list">
            {opponents.map((opp) => {
              const alreadySkipped = !!powers?.skipped.includes(opp.id)
              const alreadyHalved = !!powers?.halved.includes(opp.id)
              const safeFromSkip = pickingKind === 'skip' && lastSkippedIds.includes(opp.id)
              const ddProtected = pickingKind === 'skip' && ddPlayerId === opp.id
              const disabled =
                alreadySkipped ||
                safeFromSkip ||
                ddProtected ||
                (pickingKind === 'halve' && alreadyHalved)
              const note = alreadySkipped
                ? 'frozen'
                : safeFromSkip
                  ? 'safe this clue'
                  : ddProtected
                    ? 'Daily Double'
                    : pickingKind === 'halve' && alreadyHalved
                      ? 'already ½'
                      : ''
              return (
                <button
                  key={opp.id}
                  type="button"
                  className="target-btn"
                  disabled={disabled}
                  onClick={() => fire(pickingKind, opp.id)}
                >
                  <span>{opp.name}</span>
                  {note && <span className="target-note">{note}</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

const chipLabel = (n: number) =>
  n >= 1000 ? `+$${Number.isInteger(n / 1000) ? n / 1000 : (n / 1000).toFixed(1)}K` : `+$${n}`

function WagerClueCard({
  wagerClue,
  clue,
  round,
  category,
  players,
  me,
  powers,
  lastSkippedIds,
  myHint,
  revealedAnswer,
  teamMode,
  memberName,
  countdown,
  onPlaySound,
  send,
}: {
  wagerClue: PublicWagerClue
  clue: { value: number; prompt: string }
  round: number
  category: string
  players: Player[]
  me: Player
  powers: CluePowers | null
  lastSkippedIds: string[]
  myHint: string | null
  revealedAnswer: string | null
  teamMode: boolean
  memberName: string
  countdown: { active: boolean; secondsLeft: number; ratio: number; expired: boolean }
  onPlaySound: () => void
  send: (m: ClientMsg) => void
}) {
  const tableCap = wagerSquareCap(wagerClue.difficulty, round)
  const minBet = wagerClueMin(me.score, wagerClue.difficulty, round)
  const cap = wagerClueCap(me.score, wagerClue.difficulty, round)
  const cappedByTable = me.score > tableCap
  const isSkipped = !!powers?.skipped.includes(me.id)
  const isHalved = !!powers?.halved.includes(me.id)
  const serverBet = wagerClue.wagers[me.id]
  const serverResp = wagerClue.responses[me.id]
  const wagerReady = wagerClue.wagerReady.includes(me.id)
  const respReady = wagerClue.responseReady.includes(me.id)
  const wagerBy = teamMode ? wagerClue.wagerBy?.[me.id] : undefined
  const respBy = teamMode ? wagerClue.responseBy?.[me.id] : undefined

  const [betAmount, setBetAmount] = useState<number>(() => serverBet ?? 0)
  const [ansDraft, setAnsDraft] = useState(() => serverResp ?? '')

  // Reset drafts whenever a fresh clue opens.
  useEffect(() => {
    setBetAmount(serverBet ?? 0)
    setAnsDraft(serverResp ?? '')
  }, [category, clue.value, wagerClue.difficulty])

  useEffect(() => {
    if (serverBet !== undefined) setBetAmount(serverBet)
  }, [serverBet])

  const addChip = (delta: number) => {
    navigator.vibrate?.(12)
    setBetAmount((prev) => Math.min(cap, prev + delta))
  }

  const submitBet = (raw: number) => {
    const clamped = Math.max(minBet, Math.min(cap, Math.round(raw)))
    setBetAmount(clamped)
    onPlaySound()
    send({
      t: 'wager:bet',
      playerId: me.id,
      amount: clamped,
      by: teamMode ? memberName || undefined : undefined,
    })
  }

  const submitAns = () => {
    const trimmed = ansDraft.trim().slice(0, 120)
    if (!trimmed) return
    send({
      t: 'wager:response',
      playerId: me.id,
      text: trimmed,
      by: teamMode ? memberName || undefined : undefined,
    })
  }

  if (wagerClue.stage === 'results') {
    const skippedSet = new Set(powers?.skipped ?? [])
    const halvedSet = new Set(powers?.halved ?? [])
    const doubledSet = new Set(powers?.doubled ?? [])
    const shieldedSet = new Set(powers?.shielded ?? [])
    return (
      <main className="stage final-card">
        <div className="kicker">🎰 {category} · {'★'.repeat(wagerClue.difficulty)}</div>
        {revealedAnswer && <div className="final-answer">{revealedAnswer}</div>}
        <div className="final-list">
          {players.map((p) => {
            const skip = skippedSet.has(p.id)
            const resp = wagerClue.responses[p.id]
            const mark = wagerClue.marks[p.id]
            const delta = wagerClue.deltas?.[p.id] ?? 0
            const deltaLabel =
              skip
                ? '🧊 Frozen'
                : delta > 0
                  ? `+${money(delta)}`
                  : delta < 0
                    ? `−${money(Math.abs(delta))}`
                    : '$0'
            return (
              <div
                key={p.id}
                className={`final-row${p.id === me.id ? ' is-me' : ''}`}
              >
                <div className="final-who">
                  <div className="final-nm">
                    {p.junior ? '⭐ ' : ''}
                    {p.name}
                    {!skip && doubledSet.has(p.id) ? ' 🔥' : ''}
                    {!skip && shieldedSet.has(p.id) ? ' 🛡️' : ''}
                    {!skip && halvedSet.has(p.id) ? ' ✂️' : ''}
                  </div>
                  {!skip && resp && <div className="final-resp">“{resp}”</div>}
                </div>
                <div className="final-right">
                  <span className={`final-bet ${mark === true ? 'ok' : mark === false ? 'bad' : ''}`}>
                    {deltaLabel}
                  </span>
                  <span className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="muted">Waiting for host to return to the board…</div>
      </main>
    )
  }

  if (isSkipped) {
    return (
      <main className="stage final-card">
        <div className="kicker">🎰 {category} · {'★'.repeat(wagerClue.difficulty)}</div>
        <div className="frozen-card">
          <div className="frozen-big">🧊 FROZEN OUT!</div>
          <div className="muted">
            Someone played Sit Out on {teamMode ? 'your team' : 'you'} for this clue. Watch the TV —
            you&apos;re protected on the next clue!
          </div>
        </div>
      </main>
    )
  }

  const chipDenoms =
    cap <= 500
      ? [50, 100, 200]
      : cap <= 2500
        ? [100, 250, 500, 1000]
        : [100, 500, 1000, 2500]
  const halfAmount = Math.max(minBet, Math.floor(cap / 2))
  const canLock = betAmount >= minBet
  const isUnchangedLock = wagerReady && serverBet === betAmount

  return (
    <main className="stage final-card">
      <div className="kicker">🎰 Wager · {'★'.repeat(wagerClue.difficulty)} · Max {money(tableCap)}</div>
      <div className="final-cat">{category}</div>

      {isHalved && (
        <div className="sabotage-note">✂️ Someone cut your wager in HALF on this clue!</div>
      )}

      {wagerClue.stage === 'wager' && (
        <div className="final-form">
          <div className={`bet-display${wagerReady ? ' locked' : ''}`} aria-live="polite">
            <div className="bet-display-label">
              {wagerReady && isUnchangedLock
                ? `✓ ${teamMode ? 'Team bet' : 'Bet'} locked${wagerBy ? ` by ${wagerBy}` : ''}`
                : 'Tap chips to stack your bet'}
            </div>
            <div className="bet-display-amount">{money(betAmount)}</div>
            <div className="bet-display-sub">
              Min {money(minBet)} · Max {money(cap)}
              {me.score < 200
                ? ' (House Stake!)'
                : cappedByTable
                  ? ' (Table cap)'
                  : ''}
            </div>
          </div>

          <div className="chip-grid" style={{ '--chip-cols': chipDenoms.length } as React.CSSProperties}>
            {chipDenoms.map((amt) => (
              <button
                key={amt}
                type="button"
                className="chip-btn"
                disabled={betAmount >= cap}
                onClick={() => addChip(amt)}
              >
                {chipLabel(amt)}
              </button>
            ))}
          </div>

          <div className="bet-actions">
            <button
              type="button"
              className="bet-act-btn clear"
              disabled={betAmount === 0}
              onClick={() => setBetAmount(0)}
            >
              Clear
            </button>
            <button
              type="button"
              className="bet-act-btn"
              onClick={() => setBetAmount(halfAmount)}
            >
              Half ({money(halfAmount)})
            </button>
            <button
              type="button"
              className="bet-act-btn allin"
              onClick={() => setBetAmount(cap)}
            >
              {cappedByTable ? `Max (${money(cap)})` : `All-In (${money(cap)})`}
            </button>
          </div>

          <button
            type="button"
            className="final-submit"
            disabled={!canLock || isUnchangedLock}
            onClick={() => submitBet(betAmount)}
          >
            {!canLock
              ? `Add at least ${money(minBet)}`
              : isUnchangedLock
                ? `✓ Locked at ${money(betAmount)}`
                : wagerReady
                  ? `Update bet to ${money(betAmount)}`
                  : `Lock in ${money(betAmount)}`}
          </button>
        </div>
      )}

      {wagerClue.stage === 'clue' && (
        <div className="final-form">
          <div className="clue-box">
            <div className="clue-prompt">{clue.prompt}</div>
            {myHint && (
              <div className="hint-banner">
                <div className="hint-label">💡 Private Hint</div>
                <div className="hint-pattern">{myHint}</div>
              </div>
            )}
          </div>
          <input
            type="text"
            disabled
            readOnly
            value=""
            placeholder="Listen to the host — typing opens soon…"
          />
          <button type="button" className="final-submit" disabled>
            Answer entry locked
          </button>
        </div>
      )}

      {wagerClue.stage === 'writing' && (
        <form
          className="final-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (countdown.active && countdown.expired) return
            submitAns()
          }}
        >
          <div className="clue-box">
            <div className="clue-prompt">{clue.prompt}</div>
            {myHint && (
              <div className="hint-banner">
                <div className="hint-label">💡 Private Hint</div>
                <div className="hint-pattern">{myHint}</div>
              </div>
            )}
            {countdown.active && (
              <div className={`mini-timer${countdown.secondsLeft <= 5 ? ' urgent' : ''}`}>
                <div className="mini-timer-bar" style={{ width: `${countdown.ratio * 100}%` }} />
              </div>
            )}
          </div>
          {countdown.active && (
            <div className="final-cap">
              {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s remaining`}
            </div>
          )}
          <input
            type="text"
            maxLength={120}
            autoComplete="off"
            disabled={countdown.active && countdown.expired}
            placeholder={teamMode ? "Type your team's answer…" : 'Type your answer…'}
            value={ansDraft}
            onChange={(e) => setAnsDraft(e.target.value)}
          />
          <button
            type="submit"
            className="final-submit"
            disabled={!ansDraft.trim() || (countdown.active && countdown.expired)}
          >
            {respReady ? 'Update answer' : 'Submit answer'}
          </button>
          {respReady && (
            <div className="final-saved">
              ✓ {teamMode ? 'Team answer' : 'Answer'} submitted
              {respBy ? ` by ${respBy}` : ''}
              {serverResp ? `: “${serverResp}”` : ''}
            </div>
          )}
        </form>
      )}

      {wagerClue.stage === 'judge' && (
        <div className="final-form">
          <div className="clue-box">
            <div className="clue-prompt">{clue.prompt}</div>
          </div>
          {serverResp && <div className="final-saved">Your answer: “{serverResp}”</div>}
          <div className="muted">Pencils down — host is scoring answers…</div>
        </div>
      )}

      {(wagerClue.stage === 'wager' ||
        wagerClue.stage === 'clue' ||
        wagerClue.stage === 'writing') && (
        <PowerUpTray
          me={me}
          players={players}
          powers={powers}
          lastSkippedIds={lastSkippedIds}
          phase={wagerClue.stage === 'wager' ? 'wager-pre' : 'wager-post'}
          lockedOut={false}
          ddPlayerId={null}
          onPlaySound={onPlaySound}
          send={send}
        />
      )}
    </main>
  )
}

function DailyDoubleCard({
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

function FinalCard({
  final,
  players,
  me,
  teamMode,
  memberName,
  countdown,
  send,
}: {
  final: PublicFinal
  players: Player[]
  me: Player
  teamMode: boolean
  memberName: string
  countdown: { active: boolean; secondsLeft: number; ratio: number; expired: boolean }
  send: (m: ClientMsg) => void
}) {
  const cap = wagerCap(me.score)
  const storageKey = `fj.final.${me.id}.${final.category}`

  const readSaved = () => {
    try {
      const raw = sessionStorage.getItem(storageKey)
      return raw
        ? (JSON.parse(raw) as {
            wagerDraft?: string
            lockedWager?: number | null
            answerDraft?: string
            submittedAnswer?: string | null
          })
        : null
    } catch {
      return null
    }
  }

  const [wagerDraft, setWagerDraft] = useState(() => readSaved()?.wagerDraft ?? '')
  const [lockedWager, setLockedWager] = useState<number | null>(() => readSaved()?.lockedWager ?? null)
  const [answerDraft, setAnswerDraft] = useState(() => readSaved()?.answerDraft ?? '')
  const [submittedAnswer, setSubmittedAnswer] = useState<string | null>(
    () => readSaved()?.submittedAnswer ?? null,
  )

  // Reload saved drafts if player or Final Jeopardy category changes.
  useEffect(() => {
    const saved = readSaved()
    setWagerDraft(saved?.wagerDraft ?? '')
    setLockedWager(saved?.lockedWager ?? null)
    setAnswerDraft(saved?.answerDraft ?? '')
    setSubmittedAnswer(saved?.submittedAnswer ?? null)
  }, [storageKey])

  // Persist locally so a Safari refresh mid-Final doesn't wipe what you typed.
  useEffect(() => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ wagerDraft, lockedWager, answerDraft, submittedAnswer }),
      )
    } catch {
      /* ignore storage errors */
    }
  }, [storageKey, wagerDraft, lockedWager, answerDraft, submittedAnswer])

  const wagerReady = final.wagerReady.includes(me.id)
  const responseReady = final.responseReady.includes(me.id)
  const wagerBy = teamMode ? final.wagerBy?.[me.id] : undefined
  const responseBy = teamMode ? final.responseBy?.[me.id] : undefined

  const submitWager = (raw: number) => {
    const clamped = Math.max(0, Math.min(cap, Math.round(Number.isFinite(raw) ? raw : 0)))
    setWagerDraft(String(clamped))
    setLockedWager(clamped)
    send({ t: 'final:wager', playerId: me.id, amount: clamped, by: teamMode ? memberName || undefined : undefined })
  }

  const submitAnswer = () => {
    const trimmed = answerDraft.trim().slice(0, 120)
    if (!trimmed) return
    setSubmittedAnswer(trimmed)
    send({ t: 'final:response', playerId: me.id, text: trimmed, by: teamMode ? memberName || undefined : undefined })
  }

  if (final.stage === 'results') {
    const standings = [...players].sort((a, b) => b.score - a.score)
    const top = standings[0]?.score
    return (
      <main className="stage final-card">
        <div className="kicker">Final Jeopardy</div>
        <div className="final-answer">{final.answer}</div>
        <div className="final-list">
          {standings.map((p) => {
            const resp = final.responses[p.id]
            const mark = final.marks[p.id]
            const wager = final.wagers[p.id] ?? 0
            return (
              <div
                key={p.id}
                className={`final-row${p.score === top ? ' winner' : ''}${p.id === me.id ? ' is-me' : ''}`}
              >
                <div className="final-who">
                  <div className="final-nm">{p.name}</div>
                  {resp && <div className="final-resp">“{resp}”</div>}
                </div>
                <div className="final-right">
                  <span className={`final-bet ${mark === true ? 'ok' : mark === false ? 'bad' : ''}`}>
                    {mark === true ? '✓ +' : mark === false ? '✕ −' : ''}
                    {money(wager).replace('-', '')}
                  </span>
                  <span className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              </div>
            )
          })}
        </div>
      </main>
    )
  }

  return (
    <main className="stage final-card">
      <div className="kicker">Final Jeopardy</div>
      <div className="final-cat">{final.category}</div>

      {final.stage === 'category' && (
        <>
          <div className="final-cap">
            {teamMode ? 'Your team can wager' : 'You can wager'} up to {money(cap)}
          </div>
          <div className="muted">Waiting for the host to open wagers…</div>
        </>
      )}

      {final.stage === 'wagers' && (
        <form
          className="final-form"
          onSubmit={(e) => {
            e.preventDefault()
            submitWager(Number(wagerDraft) || 0)
          }}
        >
          <div className="final-cap">
            {teamMode ? "Enter your team's wager" : 'Enter your wager'} (max {money(cap)})
          </div>
          <div className="quick-bets">
            <button type="button" className="quick-btn" onClick={() => setWagerDraft('0')}>
              $0
            </button>
            <button
              type="button"
              className="quick-btn"
              onClick={() => setWagerDraft(String(Math.floor(cap / 2)))}
            >
              Half ({money(Math.floor(cap / 2))})
            </button>
            <button type="button" className="quick-btn" onClick={() => setWagerDraft(String(cap))}>
              All in ({money(cap)})
            </button>
          </div>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={cap}
            placeholder="0"
            value={wagerDraft}
            onChange={(e) => setWagerDraft(e.target.value)}
          />
          <button type="submit" className="final-submit">
            {wagerReady ? 'Update wager' : 'Lock in wager'}
          </button>
          {wagerReady && (
            <div className="final-saved">
              ✓ {teamMode ? 'Team wager' : 'Wager'} locked in
              {wagerBy ? ` by ${wagerBy}` : ''}
              {lockedWager !== null ? ` (${money(lockedWager)})` : ''}
            </div>
          )}
          <div className="muted">
            {final.wagerReady.length} of {players.length} {teamMode ? 'teams' : 'players'} ready
          </div>
        </form>
      )}

      {final.stage === 'clue' && (
        <div className="final-form">
          {final.prompt && (
            <div className="clue-box">
              <div className="clue-prompt">{final.prompt}</div>
            </div>
          )}
          <input
            type="text"
            disabled
            placeholder="Waiting for host to finish reading…"
            value=""
            readOnly
          />
          <button type="button" className="final-submit" disabled>
            Answer entry locked
          </button>
          <div className="muted">Listen while the host reads the clue — timer starts soon!</div>
        </div>
      )}

      {final.stage === 'writing' && (
        <form
          className="final-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (countdown.active && countdown.expired) return
            submitAnswer()
          }}
        >
          {final.prompt && (
            <div className="clue-box">
              <div className="clue-prompt">{final.prompt}</div>
              {countdown.active && (
                <div className={`mini-timer${countdown.secondsLeft <= 5 ? ' urgent' : ''}`}>
                  <div className="mini-timer-bar" style={{ width: `${countdown.ratio * 100}%` }} />
                </div>
              )}
            </div>
          )}
          {countdown.active && (
            <div className="final-cap">
              {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s remaining`}
            </div>
          )}
          <input
            type="text"
            maxLength={120}
            autoComplete="off"
            disabled={countdown.active && countdown.expired}
            placeholder={teamMode ? "Type your team's answer…" : 'Type your answer…'}
            value={answerDraft}
            onChange={(e) => setAnswerDraft(e.target.value)}
          />
          <button
            type="submit"
            className="final-submit"
            disabled={!answerDraft.trim() || (countdown.active && countdown.expired)}
          >
            {responseReady ? 'Update answer' : 'Submit answer'}
          </button>
          {responseReady && (
            <div className="final-saved">
              ✓ {teamMode ? 'Team answer' : 'Answer'} submitted
              {responseBy ? ` by ${responseBy}` : ''}
              {submittedAnswer ? `: “${submittedAnswer}”` : ''}
            </div>
          )}
          <div className="muted">
            {final.responseReady.length} of {players.length} {teamMode ? 'team answers' : 'answers'} in
          </div>
        </form>
      )}

      {final.stage === 'adjudicate' && (
        <>
          {final.answer && <div className="final-answer">{final.answer}</div>}
          {final.prompt && (
            <div className="clue-box">
              <div className="clue-prompt">{final.prompt}</div>
            </div>
          )}
          {final.spotlightId && (
            <div className="final-cap">
              📺 Now revealing: {players.find((p) => p.id === final.spotlightId)?.name ?? ''}
            </div>
          )}
          {submittedAnswer && (
            <div className="final-saved">Your answer: “{submittedAnswer}”</div>
          )}
          <div className="muted">Pencils down — watch the TV for reveals!</div>
        </>
      )}
    </main>
  )
}
