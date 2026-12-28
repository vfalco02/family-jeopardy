import { useEffect, useState, type CSSProperties } from 'react'
import { useGame } from '../lib/useGame.js'
import { formatMembers, money } from '../lib/format.js'
import { COL_COLORS } from '../lib/palette.js'
import { useBuzzUrl } from '../lib/useBuzzUrl.js'
import { useCountdown } from '../lib/useCountdown.js'
import { useFreezeClock } from '../lib/useFreezeClock.js'
import { useWakeLock } from '../lib/useWakeLock.js'
import { fillTierCategories } from '../../shared/rules.js'
import { HIDDEN_SPACE_META, MAX_HAND_SIZE, SHOP_BY_ID, totalHandCount } from '../../shared/shop.js'
import { activeBoard, ROUND_NAMES, type GameState } from '../../shared/types.js'
import { BoardBuilder } from './components/BoardBuilder.js'
import { BoardPreviewPanel } from './components/BoardPreviewPanel.js'
import { DailyDoubleHostPanel } from './components/DailyDoubleHostPanel.js'
import { FinalPanel } from './components/FinalPanel.js'
import { CluePowerBadges, PowerBadges } from './components/PowerBadges.js'
import { SettingsPanel } from './components/SettingsPanel.js'
import { WagerHostPanel } from './components/WagerHostPanel.js'
import './host.css'

const PIN_KEY = 'fj.hostPin'
const PINS_KEY = 'fj.hostPins'

type MovingSpecial = {
  cat: number
  clue: number
  kind: 'dailyDouble' | 'hiddenSpace'
  label: string
}

type HostPins = {
  r1: string[]
  r2: string[]
  final: string | null
}

function loadPins(): HostPins {
  try {
    const raw = sessionStorage.getItem(PINS_KEY)
    if (!raw) return { r1: [], r2: [], final: null }
    const parsed = JSON.parse(raw) as Partial<HostPins>
    return {
      r1: Array.isArray(parsed.r1) ? parsed.r1.filter((x): x is string => typeof x === 'string') : [],
      r2: Array.isArray(parsed.r2) ? parsed.r2.filter((x): x is string => typeof x === 'string') : [],
      final: typeof parsed.final === 'string' ? parsed.final : null,
    }
  } catch {
    return { r1: [], r2: [], final: null }
  }
}

export default function Host() {
  const [pin, setPin] = useState(() => localStorage.getItem(PIN_KEY) ?? '')
  const [pinDraft, setPinDraft] = useState('')
  const [name, setName] = useState('')
  const [building, setBuilding] = useState(false)
  const [draftR1, setDraftR1] = useState<string[]>([])
  const [draftR2, setDraftR2] = useState<string[]>([])
  const [draftFinal, setDraftFinal] = useState<string | null>(null)
  const [pins, setPins] = useState<HostPins>(loadPins)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [moveMode, setMoveMode] = useState(false)
  const [moving, setMoving] = useState<MovingSpecial | null>(null)

  const {
    state,
    catalog,
    canUndo,
    onlineIds,
    onlineMembers,
    serverOffset,
    status,
    denyReason,
    error,
    send,
  } = useGame<GameState>('host', pin)
  const countdown = useCountdown(state?.timerEndsAt, state?.timerDurationMs, undefined, serverOffset)
  const buzzUrl = useBuzzUrl()

  const { r1: pinnedR1, r2: pinnedR2, final: pinnedFinal } = pins
  const hasPins = pinnedR1.length > 0 || pinnedR2.length > 0 || pinnedFinal !== null

  useEffect(() => {
    if (!state || state.phase !== 'board' || state.active || state.final) {
      setMoveMode(false)
      setMoving(null)
    }
  }, [state?.phase, state?.round, state?.active, state?.final])

  useEffect(() => {
    try {
      if (!hasPins) {
        sessionStorage.removeItem(PINS_KEY)
      } else {
        sessionStorage.setItem(PINS_KEY, JSON.stringify(pins))
      }
    } catch {
      /* storage unavailable */
    }
  }, [pins, hasPins])

  // If the host refreshed during lobby preview with pinned categories, hydrate the
  // catalog in the background so "Re-deal open slots" works immediately.
  useEffect(() => {
    if (status === 'open' && hasPins && !catalog) {
      send({ t: 'catalog:get' })
    }
  }, [status, hasPins, catalog, send])

  const maxFrozenUntil = Math.max(0, ...Object.values(state?.buzzer?.frozenUntil ?? {}))
  const freezeNow = useFreezeClock(maxFrozenUntil, serverOffset, 100)

  // Keep the screen awake — a host phone that sleeps mid-round is useless.
  useWakeLock()

  const clearDraft = () => {
    setDraftR1([])
    setDraftR2([])
    setDraftFinal(null)
  }

  const clearPins = () => {
    setPins({ r1: [], r2: [], final: null })
  }

  const difficulty = state?.difficulty ?? 'all'

  const buildPickedBoard = () => {
    if (!catalog) return
    const round1 = fillTierCategories(catalog.categories, 1, draftR1, [], difficulty)
    const round2 = fillTierCategories(catalog.categories, 2, draftR2, [], difficulty)
    setPins({ r1: [...draftR1], r2: [...draftR2], final: draftFinal })
    send({ t: 'game:build', round1, round2, finalAnswer: draftFinal })
    clearDraft()
    setBuilding(false)
  }

  const redealBoard = () => {
    if (hasPins && catalog) {
      const prevAutoR1 = (state?.rounds[0] ?? [])
        .map((c) => c.title)
        .filter((t) => !pinnedR1.includes(t))
      const prevAutoR2 = (state?.rounds[1] ?? [])
        .map((c) => c.title)
        .filter((t) => !pinnedR2.includes(t))
      const round1 = fillTierCategories(catalog.categories, 1, pinnedR1, prevAutoR1, difficulty)
      const round2 = fillTierCategories(catalog.categories, 2, pinnedR2, prevAutoR2, difficulty)
      send({ t: 'game:build', round1, round2, finalAnswer: pinnedFinal })
    } else {
      clearPins()
      send({ t: 'game:new' })
    }
  }

  const editStagedBoard = () => {
    if (!state) return
    if (hasPins) {
      setDraftR1([...pinnedR1])
      setDraftR2([...pinnedR2])
      setDraftFinal(pinnedFinal)
    } else {
      const r1Titles = (state.rounds[0] ?? []).map((c) => c.title)
      const r2Titles = (state.rounds[1] ?? []).map((c) => c.title)
      // Only pre-fill if categories match the bank (skip dummy test-board titles).
      if (state.boardId !== 'test-board' && r1Titles.length > 0) {
        setDraftR1(r1Titles)
        setDraftR2(r2Titles)
        setDraftFinal(state.bankFinal?.answer ?? null)
      }
    }
    send({ t: 'catalog:get' })
    setBuilding(true)
  }

  if (status === 'denied') {
    return (
      <div className="gate">
        <h1>Host</h1>
        <p>{denyReason}. Enter the host PIN.</p>
        <input
          type="password" inputMode="numeric" autoFocus placeholder="PIN"
          value={pinDraft} onChange={(e) => setPinDraft(e.target.value)}
        />
        <button onClick={() => { localStorage.setItem(PIN_KEY, pinDraft); setPin(pinDraft) }}>
          Unlock
        </button>
      </div>
    )
  }

  if (!state) return <div className="status">Connecting…</div>

  if (building)
    return (
      <BoardBuilder
        catalog={catalog}
        difficulty={difficulty}
        r1={draftR1}
        r2={draftR2}
        finalAnswer={draftFinal}
        setR1={setDraftR1}
        setR2={setDraftR2}
        setFinalAnswer={setDraftFinal}
        onClear={clearDraft}
        onBuild={buildPickedBoard}
        send={send}
        onClose={() => setBuilding(false)}
      />
    )

  if (settingsOpen)
    return (
      <SettingsPanel
        state={state}
        send={send}
        onClose={() => setSettingsOpen(false)}
      />
    )

  const board = activeBoard(state)
  const active = state.active ? board[state.active.cat]?.clues[state.active.clue] : null
  const activeCategory = state.active ? board[state.active.cat]?.title : null
  const buzzer = state.buzzer
  const dd = state.dailyDouble
  const ddPlayer = dd?.playerId ? state.players.find((p) => p.id === dd.playerId) ?? null : null
  const buzzWinner = buzzer?.winnerId
    ? state.players.find((p) => p.id === buzzer.winnerId) ?? null
    : null
  const allTried =
    !!buzzer &&
    state.players.length > 0 &&
    state.players.every((p) => buzzer.lockedOut.includes(p.id))
  const picker = state.pickerId
    ? state.players.find((p) => p.id === state.pickerId) ?? null
    : null
  const isTeams = state.teamMode
  const isWager = state.gameMode === 'wager'
  const shopActive = isWager || (state.settings?.classicPowerUps ?? true)
  const initScore = isWager ? (state.settings?.startingBankroll ?? 2000) : 0
  const classicMult = state.cluePowers?.valueMultiplier ?? 1
  const classicShifted = active ? Math.round(active.value * classicMult) : 0
  const classicShiftPct = Math.round((classicMult - 1) * 100)
  const classicShiftLabel =
    classicShiftPct > 0 ? `+${classicShiftPct}%` : `−${Math.abs(classicShiftPct)}%`
  const frozenNowList = buzzer
    ? state.players.filter((p) => (buzzer.frozenUntil?.[p.id] ?? 0) > freezeNow + serverOffset)
    : []

  return (
    <>
      <div className="host-topbar">
        <span className="host-badge">
          ⚡ Host{isWager ? ' · 🎰 Wager' : ''}{isTeams ? ' · Teams' : ''}
        </span>
        <div className="host-topbar-actions">
          <button
            type="button"
            className={`tiny ${state.tvSoundOn ? 'toggle-on' : 'ghost'}`}
            aria-label={state.tvSoundOn ? 'Mute TV sound' : 'Unmute TV sound'}
            onClick={() => send({ t: 'tv:sound', enabled: !state.tvSoundOn })}
          >
            {state.tvSoundOn ? '🔊' : '🔇'}
          </button>
          <button
            type="button"
            className="tiny ghost"
            onClick={() => setSettingsOpen(true)}
          >
            ⚙️ Settings
          </button>
        </div>
      </div>

      {status !== 'open' && <div className="status bad">Reconnecting…</div>}
      {error && (
        <div className="status bad" role="alert">
          {error}
        </div>
      )}
      {state.boardBanner && state.phase !== 'lobby' && !state.final && (
        <div className={`host-banner ${state.boardBanner.tone}`} role="status">
          <span className="host-banner-icon" aria-hidden="true">
            {state.boardBanner.icon}
          </span>
          <span className="host-banner-text">{state.boardBanner.text}</span>
        </div>
      )}

      {state.final ? (
        <FinalPanel
          final={state.final}
          players={state.players}
          teamMode={isTeams}
          timersEnabled={state.settings?.timersEnabled ?? true}
          countdown={countdown}
          send={send}
          canUndo={canUndo}
        />
      ) : active && state.wagerClue ? (
        <WagerHostPanel
          wagerClue={state.wagerClue}
          round={state.round}
          powers={state.cluePowers}
          players={state.players}
          teamMode={isTeams}
          timersEnabled={state.settings?.timersEnabled ?? true}
          juniorHalfPenalty={state.settings?.juniorHalfPenalty ?? true}
          countdown={countdown}
          category={activeCategory ?? ''}
          prompt={active.prompt}
          answer={active.answer}
          acceptable={active.acceptable}
          send={send}
        />
      ) : active && dd ? (
        <DailyDoubleHostPanel
          dd={dd}
          ddPlayer={ddPlayer}
          players={state.players}
          teamMode={isTeams}
          round={state.round}
          category={activeCategory ?? ''}
          prompt={active.prompt}
          answer={active.answer}
          acceptable={active.acceptable}
          answerRevealed={state.answerRevealed}
          send={send}
        />
      ) : active ? (
        <div className="clue-card">
          <div className="meta">
            {activeCategory} —{' '}
            {classicMult !== 1 ? (
              <>
                <span className="val-strike">${active.value}</span> →{' '}
                <span className={classicMult > 1 ? 'val-up' : 'val-down'}>
                  ${classicShifted} ({classicShiftLabel})
                </span>
              </>
            ) : (
              `$${active.value}`
            )}
          </div>
          <CluePowerBadges powers={state.cluePowers} players={state.players} />
          <div className="prompt">{active.prompt}</div>
          <div className="answer">
            <div className="label">Answer</div>
            <div className="text">{active.answer}</div>
            {active.acceptable.length > 0 && (
              <div className="alts">also accept: {active.acceptable.join(' · ')}</div>
            )}
          </div>

          {state.answerRevealed ? (
            <>
              <div className="status">Answer is revealed on the TV.</div>
              <button className="advance" style={{ width: '100%' }} onClick={() => send({ t: 'pass' })}>
                Continue to board
              </button>
            </>
          ) : (
            <>
              {buzzer && (
                <div className={`buzz-panel${buzzWinner ? ' won' : buzzer.open ? ' open' : ''}`}>
                  {buzzWinner ? (
                    <>
                      <div className="buzz-head">
                        <span className="buzz-tag">
                          ⚡ Buzzed in
                          {countdown.active
                            ? countdown.expired
                              ? " · Time's up!"
                              : ` · ${countdown.secondsLeft}s`
                            : ''}
                        </span>
                        <button className="tiny ghost" onClick={() => send({ t: 'buzz:clear' })}>
                          Clear buzz
                        </button>
                      </div>
                      <div className="award-row">
                        <div className="nm">
                          {buzzWinner.junior ? '⭐ ' : ''}
                          {buzzWinner.name}
                          {buzzer.winnerBy && (
                            <span className="buzz-by"> · {buzzer.winnerBy}</span>
                          )}{' '}
                          <PowerBadges id={buzzWinner.id} powers={state.cluePowers} />
                          <span style={{ color: 'var(--muted)', fontWeight: 400 }}>
                            {money(buzzWinner.score)}
                          </span>
                        </div>
                        <button
                          className="yes"
                          onClick={() => send({ t: 'award', playerId: buzzWinner.id, correct: true })}
                        >
                          ✓
                        </button>
                        <button
                          className="no"
                          onClick={() => send({ t: 'award', playerId: buzzWinner.id, correct: false })}
                        >
                          ✕
                        </button>
                      </div>
                    </>
                  ) : buzzer.open ? (
                    <div className="buzz-live">
                      <span>
                        {buzzer.lockedOut.length > 0 ? '🔔 Steal window' : '🔔 Buzzers open'}
                        {countdown.active ? ` · ${countdown.secondsLeft}s` : ' — waiting…'}
                      </span>
                      <button className="tiny ghost" onClick={() => send({ t: 'buzz:lock' })}>
                        Lock
                      </button>
                    </div>
                  ) : allTried ? (
                    <>
                      <div className="status" style={{ padding: 0 }}>
                        Everyone already tried this clue.
                      </div>
                      <button
                        className="advance"
                        style={{ width: '100%' }}
                        onClick={() => send({ t: 'pass' })}
                      >
                        Nobody got it — reveal answer
                      </button>
                    </>
                  ) : countdown.active && countdown.expired ? (
                    <>
                      <div className="status bad" style={{ padding: 0 }}>
                        ⏰ Buzz-in time&apos;s up!
                      </div>
                      <button
                        className="advance"
                        style={{ width: '100%' }}
                        onClick={() => send({ t: 'pass' })}
                      >
                        Nobody got it — reveal answer
                      </button>
                      <button
                        className="ghost"
                        style={{ width: '100%' }}
                        onClick={() => send({ t: 'buzz:open' })}
                      >
                        🔔 Re-open buzzers
                      </button>
                    </>
                  ) : (
                    <button className="advance" style={{ width: '100%' }} onClick={() => send({ t: 'buzz:open' })}>
                      🔔 Open buzzers
                    </button>
                  )}
                  {!buzzWinner && frozenNowList.length > 0 && (
                    <div className="frozen-note">
                      ❄️ Frozen:{' '}
                      {frozenNowList
                        .map((p) => {
                          const by = isTeams ? buzzer.frozenBy?.[p.id] : undefined
                          return by ? `${p.name} (${by})` : p.name
                        })
                        .join(', ')}
                    </div>
                  )}
                </div>
              )}

              <h2>{isTeams ? 'Which team answered?' : 'Who answered?'}</h2>
              {state.players.length === 0 ? (
                <div className="status">Add {isTeams ? 'teams' : 'players'} below first.</div>
              ) : (
                <div className="award">
                  {state.players.map((p) => {
                    const skipped = !!state.cluePowers?.skipped.includes(p.id)
                    const tried = !!buzzer?.lockedOut.includes(p.id) || skipped
                    return (
                      <div className={`award-row${tried ? ' tried' : ''}`} key={p.id}>
                        <div className="nm">
                          {p.junior ? '⭐ ' : ''}
                          {p.name}{' '}
                          <PowerBadges id={p.id} powers={state.cluePowers} />
                          <span style={{ color: 'var(--muted)', fontWeight: 400 }}>
                            {money(p.score)}{skipped ? ' · 🧊 frozen' : tried ? ' · tried' : ''}
                          </span>
                        </div>
                        <button
                          className="yes"
                          disabled={skipped}
                          onClick={() => send({ t: 'award', playerId: p.id, correct: true })}
                        >
                          ✓
                        </button>
                        <button
                          className="no"
                          disabled={skipped}
                          onClick={() => send({ t: 'award', playerId: p.id, correct: false })}
                        >
                          ✕
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="row2">
                <button onClick={() => send({ t: 'pass' })}>Nobody got it</button>
                <button className="ghost" onClick={() => send({ t: 'clue:close' })}>Back to board</button>
              </div>
              <div className="status">A wrong answer keeps the clue open so someone else can steal it.</div>
            </>
          )}
        </div>
      ) : state.phase === 'lobby' && state.rounds[0]?.length ? (
        <BoardPreviewPanel
          state={state}
          isWager={isWager}
          pinnedR1={pinnedR1}
          pinnedR2={pinnedR2}
          pinnedFinal={pinnedFinal}
          onStartGame={() => {
            clearDraft()
            clearPins()
            send({ t: 'game:start' })
          }}
          onEditCategories={editStagedBoard}
          onRedeal={redealBoard}
          send={send}
        />
      ) : (
        <>
          <div className="board-head-row">
            <h2>
              {board.length === 0 ? (
                'No board yet'
              ) : (
                <>
                  {ROUND_NAMES[state.round]} — pick a clue
                  {picker && <span className="picker-turn"> · ★ {picker.name}&apos;s pick</span>}
                </>
              )}
            </h2>
            {state.phase === 'board' &&
              board.some((c) =>
                c.clues.some(
                  (q) =>
                    !q.played &&
                    (q.dailyDouble || (state.settings.boardSpaces && q.hiddenSpace)),
                ),
              ) && (
                <button
                  type="button"
                  className={`tiny move-toggle${moveMode ? ' active' : ''}`}
                  onClick={() => {
                    setMoveMode((m) => !m)
                    setMoving(null)
                  }}
                >
                  {moveMode ? '✓ Done moving' : '🎯 Move DD / Tiles'}
                </button>
              )}
          </div>
          {moveMode && (
            <div className="move-banner">
              {moving
                ? `Moving ${moving.label} — tap any unplayed tile to place/swap (tap again to cancel)`
                : 'Tap any ★ Daily Double or hidden tile (🪙 🎁 💸 ❄️ 🏹) to pick it up'}
            </div>
          )}
          {board.length === 0 && (
            <div className="status">Tap “Pick categories” or “Auto-pick for me” below to build &amp; preview a board.</div>
          )}
          <div className="picker">
            {board.map((c, col) => (
              <div
                className="col"
                key={c.title}
                style={{ '--col-color': COL_COLORS[col % COL_COLORS.length] } as CSSProperties}
              >
                <div className="head" title={c.title}>{c.title}</div>
                {c.clues.map((q, row) => {
                  const isCursor = !moveMode && state.cursor.cat === col && state.cursor.clue === row
                  const trap = !q.played
                    ? (state.traps ?? []).find(
                        (t) => t.round === state.round && t.cat === col && t.clue === row,
                      )
                    : undefined
                  const space =
                    !q.played && !trap && state.settings.boardSpaces && q.hiddenSpace
                      ? HIDDEN_SPACE_META[q.hiddenSpace]
                      : null
                  const isSpecial = !q.played && !!(q.dailyDouble || space)
                  const isPicked = !!(moving && moving.cat === col && moving.clue === row)
                  const blockedDrop = !!(moveMode && moving?.kind === 'hiddenSpace' && trap)
                  const tileTitle = trap
                    ? `${SHOP_BY_ID[trap.kind].name} planted by ${trap.byName}`
                    : space
                      ? `Hidden space: ${space.label}`
                      : q.dailyDouble && !q.played
                        ? 'Daily Double'
                        : undefined
                  return (
                    <button
                      key={row}
                      className={`sq${q.played ? ' played' : ''}${isCursor ? ' cursor' : ''}${q.dailyDouble && !q.played ? ' dd-mark' : ''}${trap ? ' has-trap' : ''}${space ? ` has-${space.tone}` : ''}${moveMode && !moving && isSpecial ? ' move-source' : ''}${isPicked ? ' moving-picked' : ''}${moveMode && moving && !isPicked && !q.played && !blockedDrop ? ' move-target' : ''}`}
                      disabled={q.played || blockedDrop}
                      title={tileTitle}
                      onClick={() => {
                        if (!moveMode) {
                          send({ t: 'cursor:set', cat: col, clue: row })
                          send({ t: 'cursor:select' })
                          return
                        }
                        if (!moving) {
                          if (q.dailyDouble) {
                            setMoving({
                              cat: col,
                              clue: row,
                              kind: 'dailyDouble',
                              label: '★ Daily Double',
                            })
                          } else if (space) {
                            setMoving({
                              cat: col,
                              clue: row,
                              kind: 'hiddenSpace',
                              label: `${space.icon} ${space.name}`,
                            })
                          }
                          return
                        }
                        if (moving.cat === col && moving.clue === row) {
                          setMoving(null)
                          return
                        }
                        if (moving.kind === 'dailyDouble' && q.dailyDouble) {
                          setMoving({
                            cat: col,
                            clue: row,
                            kind: 'dailyDouble',
                            label: '★ Daily Double',
                          })
                          return
                        }
                        send({
                          t: 'board:moveSpecial',
                          round: state.round,
                          kind: moving.kind,
                          from: { cat: moving.cat, clue: moving.clue },
                          to: { cat: col, clue: row },
                        })
                        setMoving(null)
                      }}
                    >
                      <span className="sq-val">
                        {q.played
                          ? '—'
                          : isWager
                            ? `${row + 1}★`
                            : `$${q.value}${q.dailyDouble ? '★' : ''}`}
                      </span>
                      {trap && (
                        <span className="sq-tag trap" aria-label={tileTitle}>
                          {SHOP_BY_ID[trap.kind].icon}
                        </span>
                      )}
                      {space && (
                        <span className={`sq-tag ${space.tone}`} aria-label={tileTitle}>
                          {space.icon}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          {(() => {
            const roundTraps = (state.traps ?? []).filter((t) => {
              if (t.round !== state.round) return false
              const q = board[t.cat]?.clues[t.clue]
              return !!q && !q.played
            })
            const hiddenSpacesCount = state.settings.boardSpaces
              ? board.reduce(
                  (sum, c) => sum + c.clues.filter((q) => !q.played && q.hiddenSpace).length,
                  0,
                )
              : 0
            if (roundTraps.length === 0 && hiddenSpacesCount === 0) return null
            return (
              <div className="board-intel">
                {roundTraps.length > 0 && (
                  <div className="intel-row">
                    <span className="intel-label">Armed Traps:</span>
                    <div className="intel-chips">
                      {roundTraps.map((t, i) => {
                        const catTitle = board[t.cat]?.title ?? `Col ${t.cat + 1}`
                        const sqVal = isWager
                          ? `${t.clue + 1}★`
                          : `$${board[t.cat]?.clues[t.clue]?.value ?? ''}`
                        const meta = SHOP_BY_ID[t.kind]
                        return (
                          <span key={`${t.cat}-${t.clue}-${i}`} className="intel-chip trap">
                            {meta.icon} {t.byName} · {catTitle} {sqVal}
                          </span>
                        )
                      })}
                    </div>
                  </div>
                )}
                {hiddenSpacesCount > 0 && (
                  <div className="intel-row">
                    <span className="intel-label">Hidden Tiles ({hiddenSpacesCount}):</span>
                    <span className="intel-legend">
                      🪙 +250 · 🎁 Free Card · 💸 -$200 · ❄️ Sticky · 🏹 Robin Hood
                    </span>
                  </div>
                )}
              </div>
            )
          })()}
          {state.phase === 'roundEnd' && (
            <button
              className="advance"
              style={{ width: '100%', marginTop: 12 }}
              onClick={() => send({ t: 'round:next' })}
            >
              Start {ROUND_NAMES[state.round + 1]}
            </button>
          )}
          {state.phase === 'done' && (
            <div className="status">Both rounds are done. Final Jeopardy is below.</div>
          )}
        </>
      )}

      <h2>{isTeams ? 'Teams' : 'Players'}</h2>
      <div className="players">
        {state.phase === 'lobby' && (
          <>
            <div className="mode-toggle" role="group" aria-label="Game style">
              <button
                type="button"
                className={`mode-opt${!isWager ? ' active' : ''}`}
                onClick={() => send({ t: 'game:mode', mode: 'classic' })}
              >
                ⚡ Classic
              </button>
              <button
                type="button"
                className={`mode-opt wager-opt${isWager ? ' active' : ''}`}
                onClick={() => send({ t: 'game:mode', mode: 'wager' })}
              >
                🎰 Wager Mode
              </button>
            </div>
            <div className="mode-toggle" role="group" aria-label="Team mode">
              <button
                type="button"
                className={`mode-opt${!isTeams ? ' active' : ''}`}
                onClick={() => send({ t: 'game:teamMode', enabled: false })}
              >
                👤 Solo
              </button>
              <button
                type="button"
                className={`mode-opt${isTeams ? ' active' : ''}`}
                onClick={() => send({ t: 'game:teamMode', enabled: true })}
              >
                👥 Teams
              </button>
            </div>
            <div className="diff-toggle" role="group" aria-label="Category difficulty">
              {(
                [
                  { id: 'all', label: '🌐 Mix' },
                  { id: 'family', label: '👨‍👩‍👧 Family' },
                  { id: 'adult', label: '🍸 Adult' },
                  { id: 'extreme', label: '🔥 Extreme' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`mode-opt diff-${opt.id}${difficulty === opt.id ? ' active' : ''}`}
                  onClick={() => send({ t: 'game:difficulty', difficulty: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="status" style={{ padding: '2px 0' }}>
              {difficulty === 'family'
                ? 'Family (10+): kid-friendly categories for ages 10 and up.'
                : difficulty === 'adult'
                  ? 'Adult (18+): classic pub-trivia difficulty.'
                  : difficulty === 'extreme'
                    ? 'Extreme: hardest trivia-buff categories.'
                    : isWager
                      ? `Mix of all difficulties · Everyone starts with ${money(initScore)}.`
                      : 'Mix of all difficulties · Tap ⭐ on kids for Junior perks.'}
            </div>
          </>
        )}

        {state.players.map((p) => {
          const members = onlineMembers[p.id] ?? []
          const memberSummary = formatMembers(members)
          const handCount = totalHandCount(p.powerUps)
          return (
            <div className="player-row" key={p.id}>
              <div className="who">
                <div className="nm">
                  {onlineIds.includes(p.id) && <span className="online-dot" title="Phone connected" />}
                  {p.name}
                </div>
                {isTeams && (
                  <div className={`team-members${memberSummary ? '' : ' empty'}`}>
                    {memberSummary ? `👥 ${memberSummary}` : 'No phones connected'}
                  </div>
                )}
                <div className="sc-line">
                  <span className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                  {shopActive && (
                    <>
                      <span className="coin-pill" title="Brawl Coins">
                        🪙 {p.coins ?? 0}
                      </span>
                      {handCount > 0 && (
                        <span className="hand-pill" title="Power-up cards in hand">
                          🃏 {handCount}/{MAX_HAND_SIZE}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
              <button
                type="button"
                className={`tiny ${p.junior ? 'jr-on' : 'ghost'}`}
                title={p.junior ? 'Junior player (tap to turn off)' : 'Mark as Junior player'}
                onClick={() => send({ t: 'player:junior', id: p.id, junior: !p.junior })}
              >
                {p.junior ? '⭐ JR' : '☆'}
              </button>
              <button className="tiny" onClick={() => send({ t: 'score:adjust', id: p.id, delta: -100 })}>−100</button>
              <button className="tiny" onClick={() => send({ t: 'score:adjust', id: p.id, delta: 100 })}>+100</button>
              <button className="tiny ghost" onClick={() => send({ t: 'player:remove', id: p.id })}>✕</button>
            </div>
          )
        })}
        <form
          className="add"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            send({ t: 'player:add', name })
            setName('')
          }}
        >
          <input
            placeholder={isTeams ? 'Add team (e.g. Team Red)' : 'Add player'}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit">Add</button>
        </form>
        {isTeams && state.players.length === 0 && (
          <button
            className="ghost"
            onClick={() => {
              send({ t: 'player:add', name: 'Team 1' })
              send({ t: 'player:add', name: 'Team 2' })
            }}
          >
            + Quick add Team 1 &amp; Team 2
          </button>
        )}
        <div className="status" style={{ paddingTop: 2 }}>
          {isTeams ? 'Team buzzers:' : 'Player buzzers:'} <strong>{buzzUrl}</strong>
        </div>
        {state.phase === 'board' && (
          <button
            className={state.showQr ? 'advance' : 'ghost'}
            onClick={() => send({ t: 'qr:toggle' })}
          >
            {state.showQr ? 'Hide buzzer QR on TV' : 'Show buzzer QR on TV'}
          </button>
        )}
        {state.players.some((p) => p.score !== initScore) && (
          <button
            className="ghost"
            onClick={() =>
              confirm(
                `Reset all ${isTeams ? 'team' : 'player'} scores to ${money(initScore)}? The current board stays intact.`,
              ) && send({ t: 'scores:reset' })
            }
          >
            Reset scores to {money(initScore)}
          </button>
        )}
      </div>

      {state.players.length > 0 && state.phase !== 'lobby' && (
        // Loud once the boards are done, quiet while a round is still running —
        // it's reachable early on purpose, but shouldn't invite a stray thumb.
        <button
          className={state.phase === 'done' ? 'advance' : 'ghost'}
          style={{ width: '100%', marginTop: 18 }}
          onClick={() =>
            (state.phase === 'done' || confirm('Skip to Final Jeopardy? The rest of the board is left unplayed.')) &&
            send({ t: 'final:start' })
          }
        >
          Start Final Jeopardy
        </button>
      )}

      <h2>New board</h2>
      {state.genError && <div className="status bad">{state.genError}</div>}
      <div className="players">
        {state.phase === 'lobby' ? (
          <>
            {(() => {
              const pickedCount = draftR1.length + draftR2.length
              const hasDraft = pickedCount > 0 || draftFinal !== null
              const remaining = 12 - pickedCount
              return hasDraft ? (
                <>
                  <button
                    className="advance"
                    disabled={!catalog}
                    onClick={buildPickedBoard}
                  >
                    {remaining === 0
                      ? '📋 Build & preview board (12/12)'
                      : `📋 Build & preview (${pickedCount} picked, auto-fill ${remaining})`}
                  </button>
                  <button
                    onClick={() => {
                      send({ t: 'catalog:get' })
                      setBuilding(true)
                    }}
                  >
                    Edit picked categories ({pickedCount}/12{draftFinal ? ' + Final' : ''})
                  </button>
                </>
              ) : (
                <button
                  className={state.rounds[0]?.length ? '' : 'advance'}
                  onClick={() => {
                    send({ t: 'catalog:get' })
                    setBuilding(true)
                  }}
                >
                  Pick categories
                </button>
              )
            })()}
            <button
              onClick={() => {
                clearDraft()
                clearPins()
                send({ t: 'game:new' })
              }}
            >
              Auto-pick for me
            </button>
            {state.savedBoards > 0 && (
              <button
                disabled={!!state.generating}
                onClick={() => send({ t: 'game:useSaved' })}
              >
                Use a saved board ({state.savedBoards})
              </button>
            )}
            <button
              className="ghost"
              onClick={() => {
                clearDraft()
                clearPins()
                send({ t: 'game:test' })
              }}
            >
              🧪 Test mode
            </button>
          </>
        ) : (
          <button
            className="ghost"
            onClick={() =>
              confirm('Start a new game? Scores reset to $0 and the TV returns to the lobby.') &&
              send({ t: 'game:lobby' })
            }
          >
            New game
          </button>
        )}
      </div>

      <div className="footer">
        <button disabled={!canUndo} onClick={() => send({ t: 'undo' })}>Undo</button>
      </div>
    </>
  )
}
