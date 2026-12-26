import { useEffect, useMemo, useRef, useState } from 'react'
import { useGame } from '../lib/useGame.js'
import { formatMembers, money } from '../lib/format.js'
import { qrSvgData } from '../lib/qr.js'
import { playSound, setThinkUrgent, startThinkMusic, stopThinkMusic, unlockAudio } from '../lib/sound.js'
import { useAppOrigin } from '../lib/useBuzzUrl.js'
import { useCountdown } from '../lib/useCountdown.js'
import { activeBoard, ROUND_NAMES, type PublicFinal, type PublicState } from '../../shared/types.js'
import './board.css'

const COL_COLORS = ['#ff4d94', '#b8ff2c', '#2cf6ff', '#ffe600', '#b983ff', '#ff8533']
const PLAYER_COLORS = ['#2cf6ff', '#ff4d94', '#b8ff2c', '#ffe600', '#b983ff', '#ff8533', '#5ce1e6', '#ff99cc']

export default function Board() {
  const { state, onlineMembers, serverOffset, status, send } = useGame<PublicState>('board', '')
  const appOrigin = useAppOrigin()
  const [qrMode, setQrMode] = useState<'buzz' | 'host'>('buzz')
  const soundOn = state?.tvSoundOn ?? true
  const prevRef = useRef<{
    ddKey: string | null
    winnerId: string | null
    answerRevealed: boolean
    finalStage: string | null
    finalAnswerRevealed: boolean
    finalSpotlightId: string | null
    finalMarks: Record<string, boolean>
    scores: Record<string, number>
  }>({
    ddKey: null,
    winnerId: null,
    answerRevealed: false,
    finalStage: null,
    finalAnswerRevealed: false,
    finalSpotlightId: null,
    finalMarks: {},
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

  // Run the Final Jeopardy think-music loop ONLY once the host starts the writing timer.
  const thinkShouldPlay =
    soundOn &&
    state?.final?.stage === 'writing' &&
    countdown.active &&
    !countdown.expired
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
    const scores: Record<string, number> = {}
    for (const p of state.players) scores[p.id] = p.score

    if (soundOn) {
      if (ddKey && ddKey !== prev.ddKey) {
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
      ddKey,
      winnerId,
      answerRevealed: state.answerRevealed,
      finalStage,
      finalAnswerRevealed,
      finalSpotlightId,
      finalMarks,
      scores,
    }
  }, [state, soundOn])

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

  return (
    <div className="screen">
      <div className="top-strip">
        <div className="brand-group">
          <span className="brand-bolt">⚡</span>
          <div className="brand-title">
            Family <span className="brand-pill">Jeopardy!</span>
          </div>
          <span className={`round-banner${state.round > 0 ? ' r2' : ''}`}>
            {ROUND_NAMES[state.round]}
          </span>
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

      <div className="scores">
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
                  </div>
                  {memberText && <div className="team-roster">{memberText}</div>}
                </div>
                <div className={`score${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</div>
              </div>
            )
          })
        )}
      </div>

      {active && dd?.stage === 'wager' && (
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

      {active && dd?.stage !== 'wager' && (
        <div className="clue-backdrop">
          <div
            className={`clue-modal${buzzer?.open ? ' buzz-open' : ''}${buzzWinner ? ' buzz-won' : ''}${dd ? ' dd-clue' : ''}`}
            style={{ '--col-color': dd ? '#ffe600' : activeColor } as React.CSSProperties}
          >
            <div className="clue-topbar">
              <span className="clue-cat-label">
                {dd ? `🔥 DAILY DOUBLE · ${activeCategory}` : activeCategory}
              </span>
              <span className="clue-val-badge">
                {dd ? `${ddPlayer?.name ?? ''} · ${money(dd.wager)}` : `$${active.value}`}
              </span>
            </div>
            <div className="clue-modal-body">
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

      {state.showQr && !active && (
        <JoinQrScreen
          origin={appOrigin}
          mode={qrMode}
          onMode={setQrMode}
          players={state.players}
          teamMode={state.teamMode}
          onlineMembers={onlineMembers}
          sub="Pick a clue or hide QR on host · Press ◀ ▶ to switch Player / Host QR"
        />
      )}

      {state.phase === 'done' && !active && (
        <div className="overlay">
          <h1>Final Scores</h1>
          <div className="final">
            {[...state.players].sort((a, b) => b.score - a.score).map((p) => (
              <div className="row" key={p.id}><span>{p.name}</span><span>{money(p.score)}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function RoundBreak({ state }: { state: PublicState }) {
  const standings = [...state.players].sort((a, b) => b.score - a.score)
  return (
    <div className="final-screen">
      <div className="kicker">End of {ROUND_NAMES[state.round]}</div>
      <div className="body">
        <div className="category">{ROUND_NAMES[state.round + 1] ?? 'Final Jeopardy'} is next</div>
        <div className="results">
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

function FinalScreen({
  final,
  players,
  countdown,
}: {
  final: PublicFinal
  players: { id: string; name: string; score: number }[]
  countdown: { active: boolean; secondsLeft: number; ratio: number; expired: boolean }
}) {
  const sub = {
    category: 'Make your wagers',
    wagers: 'Locking in wagers…',
    clue: 'Listen to the host…',
    writing: 'Write down your response',
    adjudicate: final.spotlightId ? 'Final Jeopardy reveal' : 'Pencils down',
    results: '',
  }[final.stage]

  if (final.stage === 'results') {
    // Scores are already settled by the time this renders, so the top row wins.
    const standings = [...players].sort((a, b) => b.score - a.score)
    const top = standings[0]?.score
    const winners = standings.filter((p) => p.score === top).map((p) => p.name)
    return (
      <div className="final-screen results-screen">
        <ConfettiBurst />
        <div className="kicker">🏆 Final Jeopardy · Champion{winners.length > 1 ? 's' : ''}: {winners.join(' & ')}</div>
        <div className="body">
          <div className="solution">{final.answer}</div>
          <div className="results">
            {standings.map((p) => {
              const mark = final.marks[p.id]
              const resp = final.responses[p.id]
              return (
                <div key={p.id} className={`row${p.score === top ? ' winner' : ''}`}>
                  <div className="who">
                    <div>{p.score === top ? '🏆 ' : ''}{p.name}</div>
                    {resp && <div className="reply">“{resp}”</div>}
                  </div>
                  <span className="wager">{money(final.wagers[p.id] ?? 0)}</span>
                  <span className={`mark ${mark === true ? 'ok' : mark === false ? 'bad' : ''}`}>
                    {mark === true ? '✓' : mark === false ? '✕' : '—'}
                  </span>
                  <span className={`total${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              )
            })}
          </div>
        </div>
        <div className="sub">Congratulations!</div>
      </div>
    )
  }

  if (final.stage === 'adjudicate' && (final.spotlightId || final.answer)) {
    const spotlight = final.spotlightId
      ? players.find((p) => p.id === final.spotlightId) ?? null
      : null
    const revealedList = (final.revealedIds ?? [])
      .map((id) => players.find((p) => p.id === id))
      .filter((p): p is { id: string; name: string; score: number } => !!p)
    const spotResp = spotlight ? final.responses[spotlight.id] : undefined
    const spotMark = spotlight ? final.marks[spotlight.id] : undefined
    const spotWager = spotlight ? final.wagers[spotlight.id] : undefined
    const spotNewTotal =
      spotlight && spotMark !== undefined && spotWager !== undefined
        ? spotlight.score + (spotMark ? spotWager : -spotWager)
        : null

    return (
      <div className="final-screen">
        <div className="kicker">Final Jeopardy · {final.category}</div>
        <div className="body">
          {final.answer && <div className="solution">{final.answer}</div>}

          {spotlight ? (
            <div
              key={spotlight.id}
              className={`fj-spotlight${spotMark === true ? ' ok' : spotMark === false ? ' bad' : ''}`}
            >
              <div className="fj-spot-head">
                <span className="fj-spot-name">{spotlight.name}</span>
                <span className="fj-spot-start">Entered with {money(spotlight.score)}</span>
              </div>
              <div className={`fj-spot-resp${spotResp ? '' : ' empty'}`}>
                {spotResp ? `“${spotResp}”` : 'No response submitted'}
              </div>
              {spotMark !== undefined && spotWager !== undefined && spotNewTotal !== null ? (
                <div className="fj-spot-verdict">
                  <span className={`fj-spot-badge ${spotMark ? 'ok' : 'bad'}`}>
                    {spotMark ? '✓ CORRECT' : '✕ WRONG'} · {spotMark ? '+' : '−'}
                    {money(spotWager).replace('-', '')}
                  </span>
                  <span className={`fj-spot-total${spotNewTotal < 0 ? ' neg' : ''}`}>
                    {money(spotNewTotal)}
                  </span>
                </div>
              ) : (
                <div className="fj-spot-wait">Waiting on host verdict…</div>
              )}
            </div>
          ) : (
            final.prompt && <div className="prompt">{final.prompt}</div>
          )}

          {revealedList.length > 1 && (
            <div className="fj-revealed-strip">
              {revealedList.map((p) => {
                const m = final.marks[p.id]
                const w = final.wagers[p.id]
                const tot = m !== undefined && w !== undefined ? p.score + (m ? w : -w) : p.score
                return (
                  <span
                    key={p.id}
                    className={`fj-rev-pill${p.id === spotlight?.id ? ' active' : ''}${m === true ? ' ok' : m === false ? ' bad' : ''}`}
                  >
                    {p.name} · {money(tot)} {m === true ? '✓' : m === false ? '✕' : ''}
                  </span>
                )
              })}
            </div>
          )}
        </div>
        <div className="sub">{sub}</div>
      </div>
    )
  }

  const readySet =
    final.stage === 'wagers'
      ? new Set(final.wagerReady)
      : final.stage === 'writing'
        ? new Set(final.responseReady)
        : null

  return (
    <div className="final-screen">
      <div className="kicker">Final Jeopardy</div>
      <div className="body">
        {final.prompt ? (
          <div className="prompt">{final.prompt}</div>
        ) : (
          <div className="category">{final.category}</div>
        )}
        {final.stage === 'writing' && countdown.active && <TimerBar countdown={countdown} />}
        {readySet && players.length > 0 && (
          <div className="ready-pills">
            {players.map((p) => {
              const done = readySet.has(p.id)
              return (
                <span key={p.id} className={`ready-pill${done ? ' done' : ''}`}>
                  {p.name} {done ? '✓' : '…'}
                </span>
              )
            })}
          </div>
        )}
      </div>
      <div className="sub">{sub}</div>
    </div>
  )
}

function TimerBar({
  countdown,
}: {
  countdown: { secondsLeft: number; ratio: number; expired: boolean }
}) {
  const urgent = countdown.secondsLeft <= 5
  return (
    <div className={`timer-wrap${urgent ? ' urgent' : ''}${countdown.expired ? ' expired' : ''}`}>
      <div className="timer-track">
        <div className="timer-fill" style={{ width: `${countdown.ratio * 100}%` }} />
      </div>
      <div className="timer-num">
        {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s`}
      </div>
    </div>
  )
}

const CONFETTI_PIECES = Array.from({ length: 40 }, (_, i) => ({
  id: i,
  left: `${(i * 2.5 + (i % 5) * 1.1) % 98}%`,
  delay: `${(i % 9) * 0.22}s`,
  duration: `${3.0 + (i % 5) * 0.55}s`,
  color: ['#ff4d94', '#b8ff2c', '#2cf6ff', '#ffe600', '#b983ff', '#ff8533'][i % 6]!,
}))

function ConfettiBurst() {
  return (
    <div className="confetti" aria-hidden="true">
      {CONFETTI_PIECES.map((c) => (
        <span
          key={c.id}
          className="confetti-bit"
          style={{
            left: c.left,
            background: c.color,
            animationDelay: c.delay,
            animationDuration: c.duration,
          }}
        />
      ))}
    </div>
  )
}

function JoinQrScreen({
  origin,
  mode,
  onMode,
  players,
  teamMode,
  onlineMembers,
  sub,
}: {
  origin: string
  mode: 'buzz' | 'host'
  onMode: (m: 'buzz' | 'host') => void
  players: { id: string; name: string }[]
  teamMode: boolean
  onlineMembers: Record<string, string[]>
  sub: string
}) {
  const url = `${origin}/${mode}`
  const qr = useMemo(() => qrSvgData(url), [url])
  const isHost = mode === 'host'

  return (
    <div className="final-screen qr-screen">
      <div className="kicker">Family Jeopardy</div>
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
