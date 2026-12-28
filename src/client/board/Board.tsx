import { useEffect, useRef, useState } from 'react'
import { useGame } from '../lib/useGame.js'
import { formatMembers, money } from '../lib/format.js'
import { COL_COLORS, PLAYER_COLORS } from '../lib/palette.js'
import { playSound, setThinkUrgent, startThinkMusic, stopThinkMusic, unlockAudio } from '../lib/sound.js'
import { useAppOrigin } from '../lib/useBuzzUrl.js'
import { useCountdown } from '../lib/useCountdown.js'
import { starsFor } from '../../shared/rules.js'
import {
  activeBoard,
  ROUND_NAMES,
  wagerSquareCap,
  type PublicState,
} from '../../shared/types.js'
import { FinalScreen } from './components/FinalScreen.js'
import { JoinQrScreen } from './components/JoinQrScreen.js'
import { PowerStrip, powerToastText } from './components/PowerStrip.js'
import { RoundBreak } from './components/RoundBreak.js'
import { TimerBar } from './components/TimerBar.js'
import { WagerClueModal } from './components/WagerClueModal.js'
import './board.css'

type ToastBanner = {
  id: string
  icon: string
  text: string
  tone: 'boost' | 'mischief'
  source: 'clue' | 'board'
  durationMs: number
}

export default function Board() {
  const { state, onlineMembers, serverOffset, status, send } = useGame<PublicState>('board', '')
  const appOrigin = useAppOrigin()
  const [qrMode, setQrMode] = useState<'buzz' | 'host'>('buzz')
  const [toast, setToast] = useState<ToastBanner | null>(null)
  const soundOn = state?.tvSoundOn ?? true
  const prevRef = useRef<{
    initialized: boolean
    ddKey: string | null
    winnerId: string | null
    answerRevealed: boolean
    finalStage: string | null
    finalAnswerRevealed: boolean
    finalSpotlightId: string | null
    finalMarks: Record<string, boolean>
    powerEventId: string | null
    boardBannerId: string | null
    scores: Record<string, number>
  }>({
    initialized: false,
    ddKey: null,
    winnerId: null,
    answerRevealed: false,
    finalStage: null,
    finalAnswerRevealed: false,
    finalSpotlightId: null,
    finalMarks: {},
    powerEventId: null,
    boardBannerId: null,
    scores: {},
  })

  const countdown = useCountdown(
    state?.timerEndsAt,
    state?.timerDurationMs,
    () => {
      stopThinkMusic()
      if (soundOn) playSound('timeUp')
    },
    serverOffset,
  )

  // Run the Final Jeopardy think music once the host opens answer entry.
  const thinkShouldPlay =
    soundOn &&
    state?.final?.stage === 'writing' &&
    (!countdown.active || !countdown.expired)
  useEffect(() => {
    if (thinkShouldPlay) {
      startThinkMusic(countdown.secondsLeft <= 5)
    } else {
      stopThinkMusic()
    }
  }, [thinkShouldPlay])

  useEffect(() => {
    if (thinkShouldPlay) setThinkUrgent(countdown.secondsLeft <= 5)
  }, [thinkShouldPlay, countdown.secondsLeft])

  useEffect(() => () => stopThinkMusic(), [])

  // Unlock Web Audio on first user interaction (remote press or click).
  useEffect(() => {
    const unlock = () => { if (soundOn) unlockAudio() }
    window.addEventListener('pointerdown', unlock, { passive: true })
    window.addEventListener('keydown', unlock, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [soundOn])

  // Play studio sound effects on live game state transitions.
  useEffect(() => {
    if (!state) return
    const prev = prevRef.current
    const ddKey =
      state.dailyDouble && state.active
        ? `${state.round}-${state.active.cat}-${state.active.clue}`
        : null
    const winnerId = state.buzzer?.winnerId ?? null
    const finalStage = state.final?.stage ?? null
    const finalAnswerRevealed = !!state.final?.answerRevealed
    const finalSpotlightId = state.final?.spotlightId ?? null
    const finalMarks: Record<string, boolean> = { ...(state.final?.marks ?? {}) }
    const powerEvent = state.cluePowers?.lastEvent ?? null
    const powerEventId = powerEvent?.id ?? null
    const boardBanner = state.boardBanner ?? null
    const boardBannerId = boardBanner?.id ?? null
    const scores: Record<string, number> = {}
    for (const p of state.players) scores[p.id] = p.score

    const newBoardBanner = prev.initialized && !!boardBanner && boardBannerId !== prev.boardBannerId
    const newPowerEvent = prev.initialized && !!powerEvent && powerEventId !== prev.powerEventId

    if (newBoardBanner) {
      setToast({
        id: boardBanner.id,
        icon: boardBanner.icon,
        text: boardBanner.text,
        tone: boardBanner.tone,
        source: 'board',
        durationMs: 4500,
      })
    } else if (newPowerEvent) {
      const info = powerToastText(powerEvent)
      setToast({
        id: powerEvent.id,
        icon: info.icon,
        text: info.text,
        tone: info.tone,
        source: 'clue',
        durationMs: 3600,
      })
    } else if (!state.active) {
      setToast((cur) => (cur?.source === 'clue' ? null : cur))
    }

    if (soundOn && prev.initialized) {
      if (newBoardBanner) {
        playSound(boardBanner.tone === 'mischief' ? 'sabotage' : 'powerUp')
      } else if (newPowerEvent) {
        playSound(powerToastText(powerEvent).tone === 'mischief' ? 'sabotage' : 'powerUp')
      } else if (ddKey && ddKey !== prev.ddKey) {
        playSound('dailyDouble')
      } else if (winnerId && winnerId !== prev.winnerId) {
        playSound('buzz')
      } else if (finalStage === 'results' && prev.finalStage && prev.finalStage !== 'results') {
        playSound('victory')
      } else if (finalStage === 'adjudicate') {
        // Check if a newly marked revealed player flipped to true/false on TV.
        let judgedMark: boolean | null = null
        for (const [id, m] of Object.entries(finalMarks)) {
          if (prev.finalMarks[id] !== m) judgedMark = m
        }
        if (judgedMark === true) playSound('correct')
        else if (judgedMark === false) playSound('wrong')
        else if (
          (finalAnswerRevealed && !prev.finalAnswerRevealed) ||
          (finalSpotlightId && finalSpotlightId !== prev.finalSpotlightId)
        ) {
          playSound('reveal')
        }
      } else if (state.answerRevealed && !prev.answerRevealed) {
        playSound('reveal')
      } else if (Object.keys(prev.scores).length > 0 && !state.final) {
        let up = false
        let down = false
        for (const p of state.players) {
          const old = prev.scores[p.id]
          if (old !== undefined && p.score > old) up = true
          if (old !== undefined && p.score < old) down = true
        }
        if (up) playSound('correct')
        else if (down) playSound('wrong')
      }
    }

    prevRef.current = {
      initialized: true,
      ddKey,
      winnerId,
      answerRevealed: state.answerRevealed,
      finalStage,
      finalAnswerRevealed,
      finalSpotlightId,
      finalMarks,
      powerEventId,
      boardBannerId,
      scores,
    }
  }, [state, soundOn])

  // Auto-dismiss the floating power-up / board banner sticker.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.durationMs)
    return () => clearTimeout(t)
  }, [toast?.id, toast?.durationMs])

  const prevSoundRef = useRef<boolean | null>(null)
  useEffect(() => {
    if (prevSoundRef.current === false && soundOn) {
      unlockAudio()
      playSound('reveal')
    }
    if (state) prevSoundRef.current = soundOn
  }, [soundOn, state])

  const toggleSound = () => {
    const next = !soundOn
    if (next) unlockAudio()
    send({ t: 'tv:sound', enabled: next })
  }

  const isQrVisible =
    !!state &&
    !state.generating &&
    (state.phase === 'lobby' ||
      state.rounds[state.round]?.length === 0 ||
      (state.showQr && !state.active))

  // The Google TV remote arrives as plain arrow keys in a WebView, so we drive
  // our own highlight instead of fighting DOM focus. Same code works on a keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isQrVisible && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'h' || e.key === 'H')) {
        setQrMode((m) => (m === 'buzz' ? 'host' : 'buzz'))
        e.preventDefault()
        return
      }
      const move = (dx: number, dy: number) => send({ t: 'cursor:move', dx, dy })
      switch (e.key) {
        case 'ArrowLeft': move(-1, 0); break
        case 'ArrowRight': move(1, 0); break
        case 'ArrowUp': move(0, -1); break
        case 'ArrowDown': move(0, 1); break
        case 'Enter':
          send(state?.answerRevealed ? { t: 'clue:close' } : { t: 'cursor:select' })
          break
        case ' ':
          send(
            state?.answerRevealed
              ? { t: 'clue:close' }
              : state?.active
                ? { t: 'buzz:open' }
                : { t: 'cursor:select' },
          )
          break
        case 'Escape': case 'Backspace':
          send(state?.showQr && !state.active ? { t: 'qr:toggle' } : { t: 'clue:close' })
          break
        case 'q': case 'Q': send({ t: 'qr:toggle' }); break
        case 'm': case 'M': send({ t: 'tv:sound', enabled: !soundOn }); break
        default: return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [send, isQrVisible, soundOn, state?.active, state?.answerRevealed, state?.showQr])

  if (!state) {
    return (
      <div className="overlay">
        <h1>Family Jeopardy</h1>
        <div>{status === 'open' ? 'Loading board…' : 'Connecting to the game server…'}</div>
      </div>
    )
  }

  if (state.generating)
    return (
      <div className="final-screen">
        <div className="kicker">Family Jeopardy</div>
        <div className="body">
          <div className="category">Writing a new board</div>
        </div>
        <div className="sub">{state.generating}</div>
      </div>
    )

  if (state.phase === 'lobby' || state.rounds[state.round]?.length === 0)
    return (
      <JoinQrScreen
        origin={appOrigin}
        mode={qrMode}
        onMode={setQrMode}
        players={state.players}
        teamMode={state.teamMode}
        gameMode={state.gameMode}
        difficulty={state.difficulty}
        onlineMembers={onlineMembers}
        sub="Waiting on the host to pick categories · Press ◀ ▶ to switch Player / Host QR"
      />
    )

  if (state.final) return <FinalScreen final={state.final} players={state.players} countdown={countdown} />
  if (state.phase === 'roundEnd') return <RoundBreak state={state} />

  const board = activeBoard(state)
  const cols = board.length
  const rows = board[0]?.clues.length ?? 0
  const active = state.active ? board[state.active.cat]?.clues[state.active.clue] : null
  const activeCategory = state.active ? board[state.active.cat]?.title : null
  const activeColor = state.active ? COL_COLORS[state.active.cat % COL_COLORS.length]! : '#2cf6ff'
  const buzzer = state.buzzer
  const dd = state.dailyDouble
  const ddPlayer = dd?.playerId ? state.players.find((p) => p.id === dd.playerId) ?? null : null
  const picker = state.pickerId ? state.players.find((p) => p.id === state.pickerId) ?? null : null
  const buzzWinner = buzzer?.winnerId
    ? state.players.find((p) => p.id === buzzer.winnerId) ?? null
    : null
  const allTried =
    !!buzzer &&
    state.players.length > 0 &&
    state.players.every((p) => buzzer.lockedOut.includes(p.id))
  const showCoins = state.gameMode === 'wager' || state.settings.classicPowerUps
  const valueMult = state.cluePowers?.valueMultiplier ?? 1
  const hasValueShift = !!active && !dd && valueMult !== 1
  const shiftedValue = active ? Math.round(active.value * valueMult) : 0
  const shiftPct = Math.round((valueMult - 1) * 100)
  const shiftLabel = shiftPct > 0 ? `+${shiftPct}%` : `−${Math.abs(shiftPct)}%`

  return (
    <div className={`screen${state.players.length > 4 ? ' many-players' : ''}`}>
      <div className="top-strip">
        <div className="brand-group">
          <span className="brand-bolt">⚡</span>
          <div className="brand-title">
            Family <span className="brand-pill">Jeopardy!</span>
          </div>
          <span className={`round-banner${state.round > 0 ? ' r2' : ''}`}>
            {ROUND_NAMES[state.round]}
          </span>
          {state.gameMode === 'wager' && (
            <span className="mode-banner">🎰 Wager Mode</span>
          )}
          {state.difficulty && state.difficulty !== 'all' && (
            <span className={`diff-banner diff-${state.difficulty}`}>
              {state.difficulty === 'family'
                ? '👨‍👩‍👧 Family 10+'
                : state.difficulty === 'adult'
                  ? '🍸 Adult 18+'
                  : '🔥 Extreme'}
            </span>
          )}
        </div>
        <div className="top-right">
          {picker && <div className="picker-banner">★ {picker.name}&apos;s pick</div>}
          <button
            className={`sound-pill${soundOn ? '' : ' muted'}`}
            onClick={toggleSound}
            title={soundOn ? 'Mute TV sound effects' : 'Enable TV sound effects'}
          >
            {soundOn ? '🔊 Sound' : '🔇 Muted'}
          </button>
        </div>
      </div>

      <div className="board-panel">
        <div className="grid" style={{ '--cols': cols, '--rows': rows } as React.CSSProperties}>
          {board.map((c, col) => (
            <div
              key={c.title}
              className="cell category"
              style={{ '--col-color': COL_COLORS[col % COL_COLORS.length] } as React.CSSProperties}
            >
              {c.title}
            </div>
          ))}
          {Array.from({ length: rows }, (_, row) =>
            board.map((c, col) => {
              const clue = c.clues[row]!
              const isCursor = !state.active && state.cursor.cat === col && state.cursor.clue === row
              return (
                <div
                  key={`${col}-${row}`}
                  className={`cell value${clue.played ? ' played' : ''}${isCursor ? ' cursor' : ''}`}
                  style={
                    {
                      gridColumn: col + 1,
                      gridRow: row + 2,
                      '--col-color': COL_COLORS[col % COL_COLORS.length],
                    } as React.CSSProperties
                  }
                >
                  {clue.played ? (
                    <span className="done-tag">DONE</span>
                  ) : state.gameMode === 'wager' ? (
                    <>
                      <span className="val-stars" aria-label={`Difficulty ${row + 1}`}>
                        {starsFor(row + 1)}
                      </span>
                      <span className="val-cap">
                        max {money(wagerSquareCap(row + 1, state.round))}
                      </span>
                      <span className="tile-dot" />
                    </>
                  ) : (
                    <>
                      <span className="val-num">${clue.value}</span>
                      <span className="tile-dot" />
                    </>
                  )}
                </div>
              )
            }),
          )}
        </div>
      </div>

      <div
        className={`scores${state.players.length > 4 ? ' two-rows' : ''}`}
        style={
          {
            '--score-cols':
              state.players.length <= 4
                ? Math.max(1, state.players.length)
                : state.players.length <= 6
                  ? 3
                  : 4,
          } as React.CSSProperties
        }
      >
        {state.players.length === 0 ? (
          <div className="player empty">
            {state.teamMode
              ? 'Add teams on the host phone or scan QR to join'
              : 'Add players on the host phone or scan QR to join'}
          </div>
        ) : (
          state.players.map((p, idx) => {
            const picking = state.pickerId === p.id
            const pColor = PLAYER_COLORS[idx % PLAYER_COLORS.length]!
            const memberText = state.teamMode ? formatMembers(onlineMembers[p.id]) : ''
            return (
              <div
                key={p.id}
                className={`player${picking ? ' picking' : ''}`}
                style={{ '--team-color': pColor } as React.CSSProperties}
              >
                <div className="player-info">
                  <div className="name">
                    {picking && <span className="pick-badge">★ </span>}
                    {p.name}
                    {p.junior && <span className="jr-badge" title="Junior player">⭐ JR</span>}
                  </div>
                  {(showCoins || memberText) && (
                    <div className="player-meta">
                      {showCoins && (
                        <span className="coin-pill" title="Brawl Coins">
                          🪙 {p.coins ?? 0}
                        </span>
                      )}
                      {memberText && <span className="team-roster">{memberText}</span>}
                    </div>
                  )}
                </div>
                <div className={`score${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</div>
              </div>
            )
          })
        )}
      </div>

      {active && state.wagerClue && (
        <WagerClueModal
          wagerClue={state.wagerClue}
          clue={active}
          round={state.round}
          category={activeCategory ?? ''}
          color={activeColor}
          players={state.players}
          powers={state.cluePowers}
          revealedAnswer={state.revealedAnswer}
          countdown={countdown}
          juniorHalfPenalty={state.settings.juniorHalfPenalty}
        />
      )}

      {active && !state.wagerClue && dd?.stage === 'wager' && (
        <div className="clue-backdrop">
          <div className="clue-modal dd-modal">
            <div className="clue-topbar dd-bar">
              <span>🔥 DAILY DOUBLE! 🔥</span>
              <span className="clue-val-badge">{activeCategory}</span>
            </div>
            <div className="clue-modal-body">
              <div className="dd-sticker">🔥 DAILY DOUBLE! 🔥</div>
              <div className="dd-cat">{activeCategory}</div>
              {ddPlayer && <div className="dd-who">{ddPlayer.name} — make your wager!</div>}
              <div className="clue-hint">Waiting for wager on phone…</div>
            </div>
          </div>
        </div>
      )}

      {active && !state.wagerClue && dd?.stage !== 'wager' && (
        <div className="clue-backdrop">
          <div
            className={`clue-modal${buzzer?.open ? ' buzz-open' : ''}${buzzWinner ? ' buzz-won' : ''}${dd ? ' dd-clue' : ''}`}
            style={{ '--col-color': dd ? '#ffe600' : activeColor } as React.CSSProperties}
          >
            <div className="clue-topbar">
              <span className="clue-cat-label">
                {dd ? `🔥 DAILY DOUBLE · ${activeCategory}` : activeCategory}
              </span>
              <span className={`clue-val-badge${hasValueShift ? ` shifted ${shiftPct > 0 ? 'up' : 'down'}` : ''}`}>
                {dd ? (
                  `${ddPlayer?.name ?? ''} · ${money(dd.wager)}`
                ) : hasValueShift ? (
                  <>
                    <span className="val-orig">${active.value}</span>
                    <span className="val-arrow">→</span>
                    <span className="val-new">${shiftedValue}</span>
                    <span className={`shift-pill ${shiftPct > 0 ? 'up' : 'down'}`}>({shiftLabel})</span>
                  </>
                ) : (
                  `$${active.value}`
                )}
              </span>
            </div>
            <div className="clue-modal-body">
              {state.cluePowers && (
                <PowerStrip powers={state.cluePowers} players={state.players} />
              )}
              <div className="clue-text">{active.prompt}</div>
              {state.revealedAnswer && (
                <div className="clue-answer">
                  <div className="clue-answer-label">✅ Correct Answer</div>
                  <div className="clue-answer-text">{state.revealedAnswer}</div>
                </div>
              )}
              {state.revealedAnswer ? (
                <div className="clue-hint">Answer revealed</div>
              ) : dd ? (
                <div className="clue-buzz won">🔥 {ddPlayer?.name ?? 'Daily Double'} · {money(dd.wager)}</div>
              ) : buzzWinner ? (
                <div className="clue-footer">
                  <div className="clue-buzz won">
                    ⚡ {buzzWinner.name}
                    {buzzer?.winnerBy ? ` · ${buzzer.winnerBy}` : ''} buzzed in!
                  </div>
                  {countdown.active && <TimerBar countdown={countdown} />}
                </div>
              ) : buzzer?.open ? (
                <div className="clue-footer">
                  <div className="clue-buzz open">
                    {buzzer.lockedOut.length > 0 ? '🔔 Steal — Buzzers Open!' : '🔔 Buzzers Open!'}
                  </div>
                  {countdown.active && <TimerBar countdown={countdown} />}
                </div>
              ) : countdown.active && countdown.expired ? (
                <div className="clue-footer">
                  <div className="clue-hint">⏰ Time&apos;s up!</div>
                  <TimerBar countdown={countdown} />
                </div>
              ) : (
                <div className="clue-hint">
                  {allTried
                    ? state.teamMode
                      ? 'Every team tried'
                      : 'Everyone tried'
                    : 'Answer in the form of a question'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          key={toast.id}
          className={`power-toast ${toast.tone}${toast.source === 'board' ? ' board-banner' : ''}`}
          role="status"
        >
          <span className="power-toast-icon">{toast.icon}</span>
          <span>{toast.text}</span>
        </div>
      )}

      {state.showQr && !active && (
        <JoinQrScreen
          origin={appOrigin}
          mode={qrMode}
          onMode={setQrMode}
          players={state.players}
          teamMode={state.teamMode}
          gameMode={state.gameMode}
          difficulty={state.difficulty}
          onlineMembers={onlineMembers}
          sub="Pick a clue or hide QR on host · Press ◀ ▶ to switch Player / Host QR"
        />
      )}

      {state.phase === 'done' && !active && (
        <div className="overlay">
          <h1>Final Scores</h1>
          <div className={`final${state.players.length > 5 ? ' two-col' : ''}`}>
            {[...state.players].sort((a, b) => b.score - a.score).map((p) => (
              <div className="row" key={p.id}><span>{p.name}</span><span>{money(p.score)}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
