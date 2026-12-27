import { useEffect, useState } from 'react'
import { useGame } from '../lib/useGame.js'
import { formatMembers, money } from '../lib/format.js'
import { useBuzzUrl } from '../lib/useBuzzUrl.js'
import { useCountdown } from '../lib/useCountdown.js'
import type { CatalogEntry, CatalogFinal } from '../../server/bank.js'
import type { ClientMsg } from '../../shared/protocol.js'
import {
  activeBoard,
  dailyDoubleCap,
  DEFAULT_SETTINGS,
  ROUND_NAMES,
  wagerCap,
  wagerClueCap,
  wagerClueMin,
  wagerSquareCap,
  type CluePowers,
  type DailyDoubleState,
  type FinalRound,
  type GameSettings,
  type GameState,
  type Player,
  type WagerClueState,
} from '../../shared/types.js'
import './host.css'

const PIN_KEY = 'fj.hostPin'
const COL_COLORS = ['#ff4d94', '#b8ff2c', '#2cf6ff', '#ffe600', '#b983ff', '#ff8533']

function fillTierCategories(
  categories: CatalogEntry[],
  n: 1 | 2,
  current: string[],
  avoid: string[] = [],
): string[] {
  const need = 6 - current.length
  if (need <= 0) return current
  const avoidSet = new Set(avoid)
  const rank = (c: CatalogEntry) =>
    (c.freshSets > 0 ? (c.plays === 0 ? 0 : 1) : 2 + c.plays) + (avoidSet.has(c.title) ? 10 : 0)
  const pool = categories
    .filter((c) => c.tier === n && !current.includes(c.title))
    .sort(() => Math.random() - 0.5)
  const levels = [...new Set(pool.map(rank))].sort((a, b) => a - b)
  const chosenTopics = new Set(
    categories.filter((c) => current.includes(c.title)).map((c) => c.topic),
  )
  const added: string[] = []
  for (const lvl of levels) {
    const atLevel = pool.filter((c) => rank(c) === lvl)
    for (const c of atLevel) {
      if (added.length === need) return [...current, ...added]
      if (chosenTopics.has(c.topic)) continue
      added.push(c.title)
      chosenTopics.add(c.topic)
    }
    for (const c of atLevel) {
      if (added.length === need) return [...current, ...added]
      if (!added.includes(c.title)) added.push(c.title)
    }
  }
  return [...current, ...added]
}

export default function Host() {
  const [pin, setPin] = useState(() => localStorage.getItem(PIN_KEY) ?? '')
  const [pinDraft, setPinDraft] = useState('')
  const [name, setName] = useState('')
  const [topics, setTopics] = useState('')
  const [building, setBuilding] = useState(false)
  const [draftR1, setDraftR1] = useState<string[]>([])
  const [draftR2, setDraftR2] = useState<string[]>([])
  const [draftFinal, setDraftFinal] = useState<string | null>(null)
  const [pinnedR1, setPinnedR1] = useState<string[]>([])
  const [pinnedR2, setPinnedR2] = useState<string[]>([])
  const [pinnedFinal, setPinnedFinal] = useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [freezeNow, setFreezeNow] = useState(() => Date.now())
  const { state, catalog, canUndo, onlineIds, onlineMembers, serverOffset, status, denyReason, send } =
    useGame<GameState>('host', pin)
  const countdown = useCountdown(state?.timerEndsAt, state?.timerDurationMs, undefined, serverOffset)
  const buzzUrl = useBuzzUrl()

  const clearDraft = () => {
    setDraftR1([])
    setDraftR2([])
    setDraftFinal(null)
  }

  const clearPins = () => {
    setPinnedR1([])
    setPinnedR2([])
    setPinnedFinal(null)
  }

  const buildPickedBoard = () => {
    if (!catalog) return
    const round1 = fillTierCategories(catalog.categories, 1, draftR1)
    const round2 = fillTierCategories(catalog.categories, 2, draftR2)
    setPinnedR1([...draftR1])
    setPinnedR2([...draftR2])
    setPinnedFinal(draftFinal)
    send({ t: 'game:build', round1, round2, finalAnswer: draftFinal })
    clearDraft()
    setBuilding(false)
  }

  const redealBoard = () => {
    const hasPins = pinnedR1.length > 0 || pinnedR2.length > 0 || pinnedFinal !== null
    if (hasPins && catalog) {
      const prevAutoR1 = (state?.rounds[0] ?? [])
        .map((c) => c.title)
        .filter((t) => !pinnedR1.includes(t))
      const prevAutoR2 = (state?.rounds[1] ?? [])
        .map((c) => c.title)
        .filter((t) => !pinnedR2.includes(t))
      const round1 = fillTierCategories(catalog.categories, 1, pinnedR1, prevAutoR1)
      const round2 = fillTierCategories(catalog.categories, 2, pinnedR2, prevAutoR2)
      send({ t: 'game:build', round1, round2, finalAnswer: pinnedFinal })
    } else {
      clearPins()
      send({ t: 'game:new' })
    }
  }

  const editStagedBoard = () => {
    if (!state) return
    const hasPins = pinnedR1.length > 0 || pinnedR2.length > 0 || pinnedFinal !== null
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

  const maxFrozenUntil = Math.max(0, ...Object.values(state?.buzzer?.frozenUntil ?? {}))
  useEffect(() => {
    if (!maxFrozenUntil) return
    const tick = () => setFreezeNow(Date.now())
    tick()
    if (maxFrozenUntil <= Date.now() + serverOffset) return
    const id = setInterval(() => {
      const now = Date.now()
      setFreezeNow(now)
      if (now + serverOffset >= maxFrozenUntil) clearInterval(id)
    }, 100)
    return () => clearInterval(id)
  }, [maxFrozenUntil, serverOffset])

  // Keep the screen awake — a host phone that sleeps mid-round is useless.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const acquire = async () => {
      try { lock = await navigator.wakeLock?.request('screen') } catch { /* unsupported or denied */ }
    }
    acquire()
    const onVisible = () => document.visibilityState === 'visible' && acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible); lock?.release() }
  }, [])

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
  const initScore = isWager ? (state.settings?.startingBankroll ?? 2000) : 0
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
          <div className="meta">{activeCategory} — ${active.value}</div>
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
                    <div className="status" style={{ padding: 0 }}>
                      Everyone already tried this clue.
                    </div>
                  ) : (
                    <>
                      {countdown.active && countdown.expired && (
                        <div className="status bad" style={{ padding: 0 }}>
                          ⏰ Buzz-in time&apos;s up — tap “Nobody got it” or re-open buzzers
                        </div>
                      )}
                      <button className="advance" style={{ width: '100%' }} onClick={() => send({ t: 'buzz:open' })}>
                        🔔 Open buzzers
                      </button>
                    </>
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
        />
      ) : (
        <>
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
          {board.length === 0 && (
            <div className="status">Tap “Pick categories” or “Auto-pick for me” below to build &amp; preview a board.</div>
          )}
          <div className="picker">
            {board.map((c, col) => (
              <div
                className="col"
                key={c.title}
                style={{ '--col-color': COL_COLORS[col % COL_COLORS.length] } as React.CSSProperties}
              >
                <div className="head" title={c.title}>{c.title}</div>
                {c.clues.map((q, row) => {
                  const isCursor = state.cursor.cat === col && state.cursor.clue === row
                  return (
                    <button
                      key={row}
                      className={`sq${q.played ? ' played' : ''}${isCursor ? ' cursor' : ''}${q.dailyDouble && !q.played ? ' dd-mark' : ''}`}
                      disabled={q.played}
                      onClick={() => {
                        send({ t: 'cursor:set', cat: col, clue: row })
                        send({ t: 'cursor:select' })
                      }}
                    >
                      {q.played
                        ? '—'
                        : isWager
                          ? `${row + 1}★`
                          : `$${q.value}${q.dailyDouble ? '★' : ''}`}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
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
            <div className="status" style={{ padding: '2px 0' }}>
              {isWager
                ? `Everyone starts with ${money(initScore)} and wagers on every clue. Tap ⭐ on kids for Junior perks & Mischief cards!`
                : 'Tap ⭐ on any player to enable Junior perks (half miss-penalty + Mischief & extra Boost cards).'}
            </div>
          </>
        )}

        {state.players.map((p) => {
          const members = onlineMembers[p.id] ?? []
          const memberSummary = formatMembers(members)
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
                <div className={`sc${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</div>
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
            <input
              placeholder="Optional: topics, e.g. space, marvel, baseball"
              value={topics}
              onChange={(e) => setTopics(e.target.value)}
            />
            <button
              className="ghost"
              disabled={!!state.generating}
              onClick={() =>
                confirm('Have Claude write a new board? This takes a minute or two.') &&
                send({ t: 'game:generate', topics })
              }
            >
              {state.generating ?? 'Generate with Claude'}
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

const ADVANCE_LABEL: Record<FinalRound['stage'], string | null> = {
  category: 'Take wagers',
  wagers: 'Reveal the clue',
  clue: '⏱️ Start timer & allow answers',
  writing: 'Pencils down',
  adjudicate: 'Show final results',
  results: null,
}

function FinalPanel({
  final,
  players,
  teamMode,
  timersEnabled,
  countdown,
  send,
  canUndo,
}: {
  final: FinalRound
  players: Player[]
  teamMode: boolean
  timersEnabled: boolean
  countdown: { active: boolean; secondsLeft: number; ratio: number; expired: boolean }
  send: (m: ClientMsg) => void
  canUndo: boolean
}) {
  const label =
    final.stage === 'clue' && !timersEnabled ? '🔓 Allow answers' : ADVANCE_LABEL[final.stage]
  const standings = [...players].sort((a, b) => b.score - a.score)
  // Real Jeopardy reveals Final Jeopardy answers lowest-score-first to build suspense!
  const revealOrder = [...players].sort((a, b) => a.score - b.score)
  const revealedIds = final.revealedIds ?? []
  const top = standings[0]?.score

  return (
    <>
      <div className="final-head">
        <div className="kicker">Final Jeopardy</div>
        <div className="cat">{final.category}</div>
      </div>

      <div className="prompt">{final.prompt}</div>
      <div className="answer" style={{ marginTop: 10 }}>
        <div className="label">Answer</div>
        <div className="text">{final.answer}</div>
        {final.acceptable.length > 0 && (
          <div className="alts">also accept: {final.acceptable.join(' · ')}</div>
        )}
      </div>

      {final.stage === 'category' && (
        <div className="status">The TV is showing the category only. Let everyone think.</div>
      )}

      {final.stage === 'wagers' && (
        <>
          <h2>
            Wagers ({final.wagerReady.length}/{players.length} locked in)
          </h2>
          <div className="players">
            {players.map((p) => (
              <WagerInput
                key={p.id}
                player={p}
                value={final.wagers[p.id] ?? 0}
                ready={final.wagerReady.includes(p.id)}
                by={teamMode ? final.wagerBy?.[p.id] : undefined}
                send={send}
              />
            ))}
          </div>
          <div className="status">
            {teamMode
              ? 'Anyone on a team can lock in their wager on their phone, or type them here.'
              : 'Players can lock in wagers on their phones or you can type them here.'}
          </div>
        </>
      )}

      {final.stage === 'clue' && (
        <div className="buzz-panel open" style={{ marginTop: 12 }}>
          <div className="buzz-tag">🔒 Reading clue — phones locked</div>
          <div className="status" style={{ padding: 0, textAlign: 'left' }}>
            Read the clue aloud, then tap below to unlock player phones
            {timersEnabled ? ' and start the countdown timer' : ''}.
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'final:advance' })}
          >
            {label}
          </button>
        </div>
      )}

      {final.stage === 'writing' && (
        <>
          <h2>
            Answers ({Object.keys(final.responses).length}/{players.length} in)
            {countdown.active && (
              <span className="picker-turn">
                {' '}· {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s`}
              </span>
            )}
          </h2>
          <div className="players">
            {players.map((p) => {
              const submitted = p.id in final.responses
              const by = teamMode ? final.responseBy?.[p.id] : undefined
              return (
                <div className="final-status-row" key={p.id}>
                  <span style={{ fontWeight: 700 }}>{p.name}</span>
                  <span className={`final-pill${submitted ? ' ready' : ''}`}>
                    {submitted ? (by ? `✓ ${by}` : '✓ Answered') : 'Typing…'}
                  </span>
                </div>
              )
            })}
          </div>
          <div className="status">Phones are unlocked and the timer is running. Tap “Pencils down” when ready.</div>
        </>
      )}

      {final.stage === 'adjudicate' && (
        <>
          <div className="players" style={{ marginTop: 12 }}>
            <button
              type="button"
              className={final.answerRevealed ? 'toggle-on' : 'advance'}
              disabled={!!final.answerRevealed}
              onClick={() => send({ t: 'final:revealAnswer' })}
            >
              {final.answerRevealed
                ? '✓ Correct answer shown on TV'
                : '📺 Show correct answer on TV'}
            </button>
          </div>

          <h2>
            Reveal &amp; judge ({Object.keys(final.marks).length}/{players.length} marked)
          </h2>
          <div className="award">
            {revealOrder.map((p) => {
              const mark = final.marks[p.id]
              const resp = final.responses[p.id]
              const wager = final.wagers[p.id] ?? 0
              const isSpotlight = final.spotlightId === p.id
              const wasRevealed = revealedIds.includes(p.id)
              const rowClass =
                mark === true ? ' is-yes' : mark === false ? ' is-no' : ''
              return (
                <div
                  className={`award-row final-judge-row${rowClass}${isSpotlight ? ' is-spotlight' : ''}`}
                  key={p.id}
                >
                  <div className="nm">
                    <div className="judge-head">
                      <span>{p.name}</span>
                      <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 13 }}>
                        {money(p.score)}
                      </span>
                      {mark === true ? (
                        <span className="final-pill ready">✓ +{money(wager).replace('-', '')}</span>
                      ) : mark === false ? (
                        <span className="final-pill wrong">✕ −{money(wager).replace('-', '')}</span>
                      ) : (
                        <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 13 }}>
                          bet {money(wager)}
                        </span>
                      )}
                    </div>
                    <div className={`final-reply${resp ? '' : ' empty'}`}>
                      {resp ? `“${resp}”` : 'No phone answer'}
                    </div>
                    <div className="reveal-row">
                      <button
                        type="button"
                        className={`tiny reveal-btn${isSpotlight ? ' on-tv' : wasRevealed ? ' ghost' : ''}`}
                        onClick={() => send({ t: 'final:revealPlayer', playerId: p.id })}
                      >
                        {isSpotlight
                          ? '👁️ On TV now'
                          : wasRevealed
                            ? '↺ Show on TV again'
                            : '📺 Reveal on TV'}
                      </button>
                    </div>
                  </div>
                  <button
                    className={`judge-yes${mark === true ? ' selected' : mark === false ? ' dimmed' : ''}`}
                    aria-pressed={mark === true}
                    onClick={() => send({ t: 'final:mark', playerId: p.id, correct: true })}
                  >
                    ✓
                  </button>
                  <button
                    className={`judge-no${mark === false ? ' selected' : mark === true ? ' dimmed' : ''}`}
                    aria-pressed={mark === false}
                    onClick={() => send({ t: 'final:mark', playerId: p.id, correct: false })}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
          </div>
          <div className="status">
            Ordered lowest score to highest. Reveal each {teamMode ? 'team' : 'player'} on TV and tap ✓ or ✕ to reveal their wager &amp; new total live.
          </div>
        </>
      )}

      {final.stage === 'results' && (
        <>
          <h2>Final standings</h2>
          <div className="stand">
            {standings.map((p) => {
              const resp = final.responses[p.id]
              return (
                <div className={`row${p.score === top ? ' winner' : ''}`} key={p.id}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{p.name}</div>
                    {resp && <div className="final-reply">“{resp}”</div>}
                  </div>
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>
                    {final.marks[p.id] === true ? '+' : final.marks[p.id] === false ? '−' : '±'}
                    {money(final.wagers[p.id] ?? 0).replace('-', '')}
                  </span>
                  <span className={`tot${p.score < 0 ? ' neg' : ''}`}>{money(p.score)}</span>
                </div>
              )
            })}
          </div>
        </>
      )}

      <div className="footer">
        {label ? (
          <button className="advance" onClick={() => send({ t: 'final:advance' })}>
            {label}
          </button>
        ) : (
          <button
            className="advance"
            onClick={() =>
              confirm('Start a new game? Scores reset to zero and the TV returns to the lobby.') &&
              send({ t: 'game:lobby' })
            }
          >
            New game
          </button>
        )}
        <button disabled={!canUndo} onClick={() => send({ t: 'undo' })}>
          Undo
        </button>
      </div>
    </>
  )
}

function PowerBadges({ id, powers }: { id: string; powers: CluePowers | null }) {
  if (!powers) return null
  const tags: string[] = []
  if (powers.doubled.includes(id)) tags.push('🔥2×')
  if (powers.shielded.includes(id)) tags.push('🛡️')
  if (powers.halved.includes(id)) tags.push('✂️½')
  if (powers.hinted.includes(id)) tags.push('💡')
  if (powers.skipped.includes(id)) tags.push('🧊')
  if (tags.length === 0) return null
  return (
    <>
      {tags.map((t) => (
        <span key={t} className="power-mini">
          {t}
        </span>
      ))}
    </>
  )
}

function WagerHostPanel({
  wagerClue,
  round,
  powers,
  players,
  teamMode,
  timersEnabled,
  juniorHalfPenalty,
  countdown,
  category,
  prompt,
  answer,
  acceptable,
  send,
}: {
  wagerClue: WagerClueState
  round: number
  powers: CluePowers | null
  players: Player[]
  teamMode: boolean
  timersEnabled: boolean
  juniorHalfPenalty: boolean
  countdown: { active: boolean; secondsLeft: number; ratio: number; expired: boolean }
  category: string
  prompt: string
  answer: string
  acceptable: string[]
  send: (m: ClientMsg) => void
}) {
  const tableCap = wagerSquareCap(wagerClue.difficulty, round)
  const skipped = new Set(powers?.skipped ?? [])
  const halved = new Set(powers?.halved ?? [])
  const doubled = new Set(powers?.doubled ?? [])
  const shielded = new Set(powers?.shielded ?? [])
  const activePlayers = players.filter((p) => !skipped.has(p.id))
  const readyCount = activePlayers.filter((p) => wagerClue.wagerReady.includes(p.id)).length
  const respCount = activePlayers.filter((p) => p.id in wagerClue.responses).length
  const markCount = activePlayers.filter((p) => p.id in wagerClue.marks).length

  return (
    <div className="clue-card">
      <div className="meta">
        🎰 {category} · {'★'.repeat(wagerClue.difficulty)} · Max {money(tableCap)}
      </div>
      <div className="prompt">{prompt}</div>
      <div className="answer">
        <div className="label">Answer</div>
        <div className="text">{answer}</div>
        {acceptable.length > 0 && (
          <div className="alts">also accept: {acceptable.join(' · ')}</div>
        )}
      </div>

      {wagerClue.stage === 'wager' && (
        <>
          <h2>
            Wagers ({readyCount}/{activePlayers.length} locked in)
          </h2>
          <div className="status" style={{ padding: '0 0 2px', textAlign: 'left' }}>
            Pre-clue cards open now: 🔥 2× Double &amp; 🧊 Sit Out.
          </div>
          <div className="players">
            {players.map((p) =>
              skipped.has(p.id) ? (
                <div key={p.id} className="final-status-row frozen-row">
                  <span style={{ fontWeight: 700 }}>
                    {p.junior ? '⭐ ' : ''}
                    {p.name}
                  </span>
                  <span className="final-pill frozen">🧊 Frozen out</span>
                </div>
              ) : (
                <WagerClueInput
                  key={p.id}
                  player={p}
                  difficulty={wagerClue.difficulty}
                  round={round}
                  value={wagerClue.wagers[p.id] ?? wagerClueMin(p.score, wagerClue.difficulty, round)}
                  ready={wagerClue.wagerReady.includes(p.id)}
                  by={teamMode ? wagerClue.wagerBy?.[p.id] : undefined}
                  powers={powers}
                  send={send}
                />
              ),
            )}
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            📺 Reveal clue on TV
          </button>
          <button type="button" className="ghost" onClick={() => send({ t: 'clue:close' })}>
            Back to board
          </button>
        </>
      )}

      {wagerClue.stage === 'clue' && (
        <div className="buzz-panel open">
          <div className="buzz-tag">🔒 Reading clue — phones locked</div>
          <div className="status" style={{ padding: 0, textAlign: 'left' }}>
            Read the clue aloud (post-clue cards 💡 Hint, 🛡️ Shield &amp; ✂️ Halve are open now), then tap below to start
            answer entry{timersEnabled ? ' and the countdown timer' : ''}.
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            {timersEnabled ? '⏱️ Start timer & allow answers' : '🔓 Allow answers'}
          </button>
        </div>
      )}

      {wagerClue.stage === 'writing' && (
        <>
          <h2>
            Answers ({respCount}/{activePlayers.length} in)
            {countdown.active && (
              <span className="picker-turn">
                {' '}· {countdown.expired ? "Time's up!" : `${countdown.secondsLeft}s`}
              </span>
            )}
          </h2>
          <div className="players">
            {players.map((p) => {
              const isSkip = skipped.has(p.id)
              const submitted = p.id in wagerClue.responses
              const by = teamMode ? wagerClue.responseBy?.[p.id] : undefined
              return (
                <div className={`final-status-row${isSkip ? ' frozen-row' : ''}`} key={p.id}>
                  <span style={{ fontWeight: 700 }}>
                    {p.junior ? '⭐ ' : ''}
                    {p.name} <PowerBadges id={p.id} powers={powers} />
                  </span>
                  <span className={`final-pill${isSkip ? ' frozen' : submitted ? ' ready' : ''}`}>
                    {isSkip ? '🧊 Frozen' : submitted ? (by ? `✓ ${by}` : '✓ In') : 'Typing…'}
                  </span>
                </div>
              )
            })}
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            🛑 Pencils down — judge answers
          </button>
        </>
      )}

      {wagerClue.stage === 'judge' && (
        <>
          <h2>
            Judge answers ({markCount}/{activePlayers.length} marked)
          </h2>
          <div className="award">
            {players.map((p) => {
              const isSkip = skipped.has(p.id)
              if (isSkip) {
                return (
                  <div className="final-status-row frozen-row" key={p.id}>
                    <span style={{ fontWeight: 700 }}>
                      {p.junior ? '⭐ ' : ''}
                      {p.name}
                    </span>
                    <span className="final-pill frozen">🧊 Frozen out ($0)</span>
                  </div>
                )
              }
              const mark = wagerClue.marks[p.id]
              const resp = wagerClue.responses[p.id]
              const rawBet =
                wagerClue.wagers[p.id] ?? wagerClueMin(p.score, wagerClue.difficulty, round)
              const isHalf = halved.has(p.id)
              const isDbl = doubled.has(p.id)
              const isShld = shielded.has(p.id)
              const effBet = isHalf ? Math.round(rawBet / 2) : rawBet
              const winAmt = isDbl ? effBet * 2 : effBet
              const lossAmt = isShld
                ? 0
                : p.junior && juniorHalfPenalty
                  ? Math.round(effBet / 2)
                  : effBet
              const rowClass = mark === true ? ' is-yes' : mark === false ? ' is-no' : ''
              return (
                <div className={`award-row final-judge-row${rowClass}`} key={p.id}>
                  <div className="nm">
                    <div className="judge-head">
                      <span>
                        {p.junior ? '⭐ ' : ''}
                        {p.name}
                      </span>
                      <PowerBadges id={p.id} powers={powers} />
                      <span style={{ color: 'var(--muted)', fontWeight: 400, fontSize: 12 }}>
                        {isHalf ? `${money(rawBet)}→${money(effBet)}` : money(rawBet)}
                        {mark === true
                          ? ` (+${money(winAmt)})`
                          : mark === false
                            ? ` (−${money(lossAmt)})`
                            : ''}
                      </span>
                    </div>
                    <div className={`final-reply${resp ? '' : ' empty'}`}>
                      {resp ? `“${resp}”` : 'No phone answer'}
                    </div>
                  </div>
                  <button
                    className={`judge-yes${mark === true ? ' selected' : mark === false ? ' dimmed' : ''}`}
                    aria-pressed={mark === true}
                    onClick={() => send({ t: 'wager:mark', playerId: p.id, correct: true })}
                  >
                    ✓
                  </button>
                  <button
                    className={`judge-no${mark === false ? ' selected' : mark === true ? ' dimmed' : ''}`}
                    aria-pressed={mark === false}
                    onClick={() => send({ t: 'wager:mark', playerId: p.id, correct: false })}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
          </div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            💰 Score &amp; show results on TV
          </button>
        </>
      )}

      {wagerClue.stage === 'results' && (
        <>
          <div className="status">Results are live on the TV.</div>
          <button
            type="button"
            className="advance"
            style={{ width: '100%' }}
            onClick={() => send({ t: 'wager:advance' })}
          >
            Continue to board
          </button>
        </>
      )}
    </div>
  )
}

function WagerClueInput({
  player,
  difficulty,
  round,
  value,
  ready,
  by,
  powers,
  send,
}: {
  player: Player
  difficulty: number
  round: number
  value: number
  ready: boolean
  by?: string
  powers: CluePowers | null
  send: (m: ClientMsg) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const minBet = wagerClueMin(player.score, difficulty, round)
  const cap = wagerClueCap(player.score, difficulty, round)
  const commit = () => send({ t: 'wager:bet', playerId: player.id, amount: Number(draft) || minBet })

  return (
    <div className="wager-row">
      <div>
        <div className="nm" style={{ fontWeight: 700 }}>
          {player.junior ? '⭐ ' : ''}
          {player.name} <PowerBadges id={player.id} powers={powers} />{' '}
          {ready && <span className="final-pill ready">✓ {by ? by : 'locked'}</span>}
        </div>
        <div className="cap">
          {money(player.score)} · {money(minBet)}–{money(cap)}
        </div>
      </div>
      <input
        type="number"
        inputMode="numeric"
        min={minBet}
        max={cap}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), commit())}
      />
    </div>
  )
}

/** Local draft so the server's clamp doesn't fight the host mid-keystroke. */
function WagerInput({
  player,
  value,
  ready,
  by,
  send,
}: {
  player: Player
  value: number
  ready: boolean
  by?: string
  send: (m: ClientMsg) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => send({ t: 'final:wager', playerId: player.id, amount: Number(draft) || 0 })

  return (
    <div className="wager-row">
      <div>
        <div className="nm" style={{ fontWeight: 700 }}>
          {player.name}{' '}
          {ready && <span className="final-pill ready">✓ {by ? by : 'locked'}</span>}
        </div>
        <div className="cap">{money(player.score)} · max {money(wagerCap(player.score))}</div>
      </div>
      <input
        type="number" inputMode="numeric" min={0} max={wagerCap(player.score)}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), commit())}
      />
    </div>
  )
}

function DailyDoubleHostPanel({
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
      <div className="meta" style={{ color: 'var(--gold)' }}>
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

/**
 * The host chooses six categories per round from the bank. Anything already
 * played is dimmed and badged rather than hidden — repeating a category on
 * purpose is a reasonable thing to want.
 */
function BoardPreviewPanel({
  state,
  isWager,
  pinnedR1,
  pinnedR2,
  pinnedFinal,
  onStartGame,
  onEditCategories,
  onRedeal,
}: {
  state: GameState
  isWager: boolean
  pinnedR1: string[]
  pinnedR2: string[]
  pinnedFinal: string | null
  onStartGame: () => void
  onEditCategories: () => void
  onRedeal: () => void
}) {
  const [tab, setTab] = useState<'r1' | 'r2' | 'final'>('r1')
  const [inspect, setInspect] = useState<{ round: number; cat: number; clue: number } | null>(null)

  useEffect(() => {
    setInspect(null)
  }, [state.boardId])

  const viewRoundIdx = tab === 'r2' ? 1 : 0
  const viewBoard = state.rounds[viewRoundIdx] ?? []
  const pinnedForRound = new Set(viewRoundIdx === 0 ? pinnedR1 : pinnedR2)
  const totalPinned = pinnedR1.length + pinnedR2.length
  const hasPins = totalPinned > 0 || pinnedFinal !== null
  const inspectedCat = inspect ? state.rounds[inspect.round]?.[inspect.cat] : null
  const inspectedClue = inspect ? inspectedCat?.clues[inspect.clue] : null

  return (
    <div className="preview-panel">
      <div className="preview-head">
        <div>
          <div className="preview-kicker">📋 Board preview · TV on Join QR</div>
          <div className="preview-sub">
            Tap any square to preview clues privately.
            {hasPins && ` 📌 ${totalPinned} picked categor${totalPinned === 1 ? 'y' : 'ies'} locked on re-deal.`}
          </div>
        </div>
      </div>

      <button
        type="button"
        className="advance"
        style={{ width: '100%' }}
        onClick={onStartGame}
      >
        ▶ Start Game on TV
      </button>

      <div className="preview-tabs" role="tablist">
        <button
          type="button"
          className={`mode-opt${tab === 'r1' ? ' active' : ''}`}
          onClick={() => { setTab('r1'); setInspect(null) }}
        >
          Round 1
        </button>
        <button
          type="button"
          className={`mode-opt${tab === 'r2' ? ' active' : ''}`}
          onClick={() => { setTab('r2'); setInspect(null) }}
        >
          Double
        </button>
        <button
          type="button"
          className={`mode-opt${tab === 'final' ? ' active' : ''}`}
          onClick={() => { setTab('final'); setInspect(null) }}
        >
          Final
        </button>
      </div>

      {tab === 'final' ? (
        state.bankFinal ? (
          <div className="clue-card preview-clue">
            <div className="meta">Final Jeopardy · {state.bankFinal.category}</div>
            <div className="prompt">{state.bankFinal.prompt}</div>
            <div className="answer">
              <div className="label">Answer</div>
              <div className="text">{state.bankFinal.answer}</div>
              {state.bankFinal.acceptable.length > 0 && (
                <div className="alts">also accept: {state.bankFinal.acceptable.join(' · ')}</div>
              )}
            </div>
          </div>
        ) : (
          <div className="status">Final Jeopardy will use the built-in sample clue.</div>
        )
      ) : (
        <>
          <div className="picker">
            {viewBoard.map((c, col) => (
              <div
                className="col"
                key={`${viewRoundIdx}-${c.title}`}
                style={{ '--col-color': COL_COLORS[col % COL_COLORS.length] } as React.CSSProperties}
              >
                <div className="head" title={c.title}>
                  {pinnedForRound.has(c.title) ? `📌 ${c.title}` : c.title}
                </div>
                {c.clues.map((q, row) => {
                  const isSelected =
                    inspect?.round === viewRoundIdx && inspect.cat === col && inspect.clue === row
                  return (
                    <button
                      key={row}
                      type="button"
                      className={`sq${isSelected ? ' cursor' : ''}${q.dailyDouble ? ' dd-mark' : ''}`}
                      onClick={() =>
                        setInspect(
                          isSelected ? null : { round: viewRoundIdx, cat: col, clue: row },
                        )
                      }
                    >
                      {isWager ? `${row + 1}★` : `$${q.value}${q.dailyDouble ? '★' : ''}`}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>

          {inspectedCat && inspectedClue && (
            <div className="clue-card preview-clue">
              <div className="buzz-head">
                <div className="meta">
                  {inspectedCat.title} —{' '}
                  {isWager
                    ? `${'★'.repeat(inspect!.clue + 1)} (max ${money(wagerSquareCap(inspect!.clue + 1, inspect!.round))})`
                    : `$${inspectedClue.value}${inspectedClue.dailyDouble ? ' · ★ Daily Double' : ''}`}
                </div>
                <button type="button" className="tiny ghost" onClick={() => setInspect(null)}>
                  ✕
                </button>
              </div>
              <div className="prompt">{inspectedClue.prompt}</div>
              <div className="answer">
                <div className="label">Answer</div>
                <div className="text">{inspectedClue.answer}</div>
                {inspectedClue.acceptable.length > 0 && (
                  <div className="alts">also accept: {inspectedClue.acceptable.join(' · ')}</div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      <div className="row2">
        <button type="button" onClick={onEditCategories}>
          ✏️ Edit categories
        </button>
        <button type="button" className="ghost" onClick={onRedeal}>
          {totalPinned > 0 && totalPinned < 12
            ? '🔀 Re-deal open slots'
            : totalPinned === 12
              ? '🔀 Re-deal clues'
              : '🔀 Re-deal'}
        </button>
      </div>
    </div>
  )
}

function BoardBuilder({
  catalog,
  r1,
  r2,
  finalAnswer,
  setR1,
  setR2,
  setFinalAnswer,
  onClear,
  onBuild,
  send,
  onClose,
}: {
  catalog: { categories: CatalogEntry[]; finals: CatalogFinal[] } | null
  r1: string[]
  r2: string[]
  finalAnswer: string | null
  setR1: (v: string[] | ((prev: string[]) => string[])) => void
  setR2: (v: string[] | ((prev: string[]) => string[])) => void
  setFinalAnswer: (v: string | null) => void
  onClear: () => void
  onBuild: () => void
  send: (m: ClientMsg) => void
  onClose: () => void
}) {
  const [topicFilter, setTopicFilter] = useState<string>('all')

  if (!catalog) {
    return (
      <>
        <div className="build-head">
          <h2 style={{ margin: '12px 0 0' }}>Build a board</h2>
          <button className="tiny ghost" onClick={onClose}>← Back</button>
        </div>
        <div className="status">Loading the clue bank…</div>
      </>
    )
  }

  const toggle = (list: string[], set: (v: string[]) => void, title: string) =>
    set(list.includes(title) ? list.filter((t) => t !== title) : list.length < 6 ? [...list, title] : list)

  const topics = ['all', ...new Set(catalog.categories.map((c) => c.topic))].sort((a, b) =>
    a === 'all' ? -1 : b === 'all' ? 1 : a.localeCompare(b),
  )

  const tier = (n: 1 | 2) =>
    catalog.categories.filter(
      (c) => c.tier === n && (topicFilter === 'all' || c.topic === topicFilter),
    )
  const pickedCount = r1.length + r2.length
  const remaining = 12 - pickedCount
  const ready = remaining === 0

  const section = (label: string, n: 1 | 2, list: string[], set: (v: string[]) => void) => (
    <>
      <div className="build-head">
        <h2 style={{ margin: '18px 0 8px' }}>{label}</h2>
        <span className={`count${list.length === 6 ? ' done' : ''}`}>{list.length} of 6</span>
      </div>
      <div className="chips">
        {tier(n).map((c) => {
          const on = list.includes(c.title)
          const exhausted = c.freshSets === 0
          const hasReusableSet = c.plays > 0 && c.freshSets > 0
          const metaParts = [c.topic]
          if (hasReusableSet) {
            metaParts.push(`played ${c.plays}×`, `${c.freshClues}/${c.totalClues} new`)
          } else if (c.freshSets > 1) {
            metaParts.push(`${c.freshSets} sets`)
          } else if (exhausted && c.freshClues > 0) {
            metaParts.push(`${c.freshClues}/${c.totalClues} new`)
          }
          return (
            <button
              key={c.title}
              className={`chip${on ? ' on' : ''}${exhausted && !on ? ' used' : ''}`}
              onClick={() => toggle(list, set, c.title)}
            >
              <span>
                <span className="t">{c.title}</span>
                <br />
                <span className="m">{metaParts.join(' · ')}</span>
              </span>
              {on ? (
                <span className="tick">✓</span>
              ) : hasReusableSet ? (
                <span className="badge reusable">
                  {c.freshSets === 1 ? 'new set' : `${c.freshSets} new sets`}
                </span>
              ) : (
                <span className={`badge ${c.plays > 0 ? 'played' : 'fresh'}`}>
                  {c.plays > 0 ? `played ${c.plays}×` : 'new'}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </>
  )

  return (
    <>
      <div className="build-head">
        <h2 style={{ margin: '12px 0 0' }}>Build a board</h2>
        <div className="host-topbar-actions">
          {(pickedCount > 0 || finalAnswer !== null) && (
            <button type="button" className="tiny ghost" onClick={onClear}>
              Clear
            </button>
          )}
          <button type="button" className="tiny" onClick={onClose}>
            ← Back
          </button>
        </div>
      </div>
      <div className="status" style={{ padding: '6px 0 0', textAlign: 'left' }}>
        Pick as many categories as you want — any open slots auto-fill when you build. You&apos;ll preview the full board in the lobby before starting the game.
      </div>

      <div className="topic-bar">
        {topics.map((t) => (
          <button
            key={t}
            className={`topic-pill${topicFilter === t ? ' active' : ''}`}
            onClick={() => setTopicFilter(t)}
          >
            {t}
          </button>
        ))}
      </div>

      {section('Round 1', 1, r1, setR1)}
      {section('Double Jeopardy', 2, r2, setR2)}

      <div className="build-head">
        <h2 style={{ margin: '18px 0 8px' }}>Final Jeopardy (optional)</h2>
        <span className="count">{finalAnswer ? 'chosen' : 'auto · least played'}</span>
      </div>
      <div className="chips">
        {catalog.finals.map((f) => {
          const on = finalAnswer === f.answer
          return (
            <button
              key={f.answer}
              className={`chip${on ? ' on' : ''}${f.plays > 0 && !on ? ' used' : ''}`}
              onClick={() => setFinalAnswer(on ? null : f.answer)}
            >
              <span className="t">{f.category}</span>
              {on ? (
                <span className="tick">✓</span>
              ) : (
                <span className={`badge ${f.plays > 0 ? 'played' : 'fresh'}`}>
                  {f.plays > 0 ? `played ${f.plays}×` : 'new'}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <div className="build-actions">
        <button type="button" className="advance" onClick={onBuild}>
          {ready
            ? '📋 Build & preview board'
            : pickedCount === 0
              ? '📋 Build board (auto-fill all 12)'
              : `📋 Build & preview (auto-fill ${remaining} left)`}
        </button>
        <div className="row2">
          <button type="button" onClick={onClose}>
            ← Back (keep picks)
          </button>
          {!ready ? (
            <button
              type="button"
              onClick={() => {
                setR1((prev) => fillTierCategories(catalog.categories, 1, prev))
                setR2((prev) => fillTierCategories(catalog.categories, 2, prev))
              }}
            >
              Preview auto-fill ({remaining})
            </button>
          ) : (
            <button type="button" className="ghost" onClick={onClear}>
              Clear picks
            </button>
          )}
        </div>
        <button
          type="button"
          className="ghost"
          onClick={() =>
            confirm('Clear every "played" mark in the bank? Categories will all show as new again.') &&
            send({ t: 'bank:reset' })
          }
        >
          Reset played marks
        </button>
      </div>
    </>
  )
}

function SettingsPanel({
  state,
  send,
  onClose,
}: {
  state: GameState
  send: (m: ClientMsg) => void
  onClose: () => void
}) {
  const s = state.settings ?? DEFAULT_SETTINGS
  const update = (patch: Partial<GameSettings>) => send({ t: 'settings:update', patch })

  const stepNum = (
    key:
      | 'buzzOpenSec'
      | 'buzzStealSec'
      | 'buzzAnswerSec'
      | 'finalSec'
      | 'freezeMs'
      | 'startingBankroll'
      | 'wagerAnswerSec',
    delta: number,
    min: number,
    max: number,
  ) => {
    const next = Math.max(min, Math.min(max, s[key] + delta))
    update({ [key]: next })
  }

  return (
    <>
      <div className="build-head">
        <h2 style={{ margin: '12px 0 0' }}>⚙️ Game Settings</h2>
        <button type="button" className="tiny advance" onClick={onClose}>
          Done
        </button>
      </div>

      <h2>Timers</h2>
      <div className="players">
        <button
          type="button"
          className={s.timersEnabled ? 'toggle-on' : 'ghost'}
          onClick={() => update({ timersEnabled: !s.timersEnabled })}
        >
          Countdown timers: {s.timersEnabled ? 'ON' : 'OFF'}
        </button>

        {s.timersEnabled && (
          <>
            <StepperRow
              label="Buzz-in window"
              sub="Time to buzz after opening"
              display={`${s.buzzOpenSec}s`}
              onMinus={() => stepNum('buzzOpenSec', -5, 5, 120)}
              onPlus={() => stepNum('buzzOpenSec', 5, 5, 120)}
              minusLabel="−5s"
              plusLabel="+5s"
              disableMinus={s.buzzOpenSec <= 5}
              disablePlus={s.buzzOpenSec >= 120}
            />
            <StepperRow
              label="Steal window"
              sub="Time to steal after a miss"
              display={`${s.buzzStealSec}s`}
              onMinus={() => stepNum('buzzStealSec', -2, 3, 60)}
              onPlus={() => stepNum('buzzStealSec', 2, 3, 60)}
              minusLabel="−2s"
              plusLabel="+2s"
              disableMinus={s.buzzStealSec <= 3}
              disablePlus={s.buzzStealSec >= 60}
            />
            <StepperRow
              label="Answer timer"
              sub="Time to answer after buzzing"
              display={`${s.buzzAnswerSec}s`}
              onMinus={() => stepNum('buzzAnswerSec', -1, 3, 30)}
              onPlus={() => stepNum('buzzAnswerSec', 1, 3, 30)}
              minusLabel="−1s"
              plusLabel="+1s"
              disableMinus={s.buzzAnswerSec <= 3}
              disablePlus={s.buzzAnswerSec >= 30}
            />
            <StepperRow
              label="Final Jeopardy timer"
              sub="Time to submit final response"
              display={`${s.finalSec}s`}
              onMinus={() => stepNum('finalSec', -5, 10, 120)}
              onPlus={() => stepNum('finalSec', 5, 10, 120)}
              minusLabel="−5s"
              plusLabel="+5s"
              disableMinus={s.finalSec <= 10}
              disablePlus={s.finalSec >= 120}
            />
          </>
        )}
      </div>

      <h2>Buzzers</h2>
      <div className="players">
        <button
          type="button"
          className={state.autoOpenBuzzers ? 'toggle-on' : 'ghost'}
          onClick={() => send({ t: 'buzzer:autoOpen', enabled: !state.autoOpenBuzzers })}
        >
          Auto-open buzzers: {state.autoOpenBuzzers ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={s.earlyBuzzFreeze ? 'toggle-on' : 'ghost'}
          onClick={() => update({ earlyBuzzFreeze: !s.earlyBuzzFreeze })}
        >
          Early-buzz freeze: {s.earlyBuzzFreeze ? 'ON' : 'OFF'}
        </button>
        {s.earlyBuzzFreeze && (
          <StepperRow
            label="Freeze penalty"
            sub={state.teamMode ? 'Freezes whole team on early tap' : 'Freezes player on early tap'}
            display={`${(s.freezeMs / 1000).toFixed(s.freezeMs % 1000 === 0 ? 0 : 1)}s`}
            onMinus={() => stepNum('freezeMs', -250, 250, 5000)}
            onPlus={() => stepNum('freezeMs', 250, 250, 5000)}
            minusLabel="−0.25s"
            plusLabel="+0.25s"
            disableMinus={s.freezeMs <= 250}
            disablePlus={s.freezeMs >= 5000}
          />
        )}
      </div>

      <h2>Gameplay &amp; TV</h2>
      <div className="players">
        <button
          type="button"
          className={state.tvSoundOn ? 'toggle-on' : 'ghost'}
          onClick={() => send({ t: 'tv:sound', enabled: !state.tvSoundOn })}
        >
          {state.tvSoundOn ? '🔊 TV sound: ON' : '🔇 TV sound: OFF'}
        </button>
        <button
          type="button"
          className={s.dailyDoubles ? 'toggle-on' : 'ghost'}
          onClick={() => update({ dailyDoubles: !s.dailyDoubles })}
        >
          Daily Doubles: {s.dailyDoubles ? 'ON' : 'OFF'}
        </button>
        <div className="status" style={{ padding: '2px 0' }}>
          Daily Doubles toggle takes effect on the next board.
        </div>
      </div>

      <h2>Wager Mode &amp; Junior</h2>
      <div className="players">
        <StepperRow
          label="Starting bankroll"
          sub="Starting cash in Wager Mode"
          display={money(s.startingBankroll)}
          onMinus={() => stepNum('startingBankroll', -500, 500, 10000)}
          onPlus={() => stepNum('startingBankroll', 500, 500, 10000)}
          minusLabel="−$500"
          plusLabel="+$500"
          disableMinus={s.startingBankroll <= 500}
          disablePlus={s.startingBankroll >= 10000}
        />
        {s.timersEnabled && (
          <StepperRow
            label="Wager answer timer"
            sub="Time to write answer in Wager Mode"
            display={`${s.wagerAnswerSec}s`}
            onMinus={() => stepNum('wagerAnswerSec', -5, 5, 90)}
            onPlus={() => stepNum('wagerAnswerSec', 5, 5, 90)}
            minusLabel="−5s"
            plusLabel="+5s"
            disableMinus={s.wagerAnswerSec <= 5}
            disablePlus={s.wagerAnswerSec >= 90}
          />
        )}
        <button
          type="button"
          className={s.juniorHalfPenalty ? 'toggle-on' : 'ghost'}
          onClick={() => update({ juniorHalfPenalty: !s.juniorHalfPenalty })}
        >
          ⭐ Junior half-penalty on misses: {s.juniorHalfPenalty ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={s.classicPowerUps ? 'toggle-on' : 'ghost'}
          onClick={() => update({ classicPowerUps: !s.classicPowerUps })}
        >
          🃏 Power-ups in Classic Mode: {s.classicPowerUps ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="footer">
        <button
          type="button"
          className="ghost"
          onClick={() => {
            send({ t: 'settings:update', patch: { ...DEFAULT_SETTINGS } })
            send({ t: 'buzzer:autoOpen', enabled: false })
            send({ t: 'tv:sound', enabled: true })
          }}
        >
          Reset defaults
        </button>
        <button type="button" className="advance" onClick={onClose}>
          Done
        </button>
      </div>
    </>
  )
}

function StepperRow({
  label,
  sub,
  display,
  onMinus,
  onPlus,
  minusLabel,
  plusLabel,
  disableMinus,
  disablePlus,
}: {
  label: string
  sub: string
  display: string
  onMinus: () => void
  onPlus: () => void
  minusLabel: string
  plusLabel: string
  disableMinus: boolean
  disablePlus: boolean
}) {
  return (
    <div className="setting-row">
      <div className="setting-meta">
        <div className="setting-label">{label}</div>
        <div className="setting-sub">{sub}</div>
      </div>
      <div className="stepper">
        <button type="button" className="tiny" disabled={disableMinus} onClick={onMinus}>
          {minusLabel}
        </button>
        <span className="stepper-val">{display}</span>
        <button type="button" className="tiny" disabled={disablePlus} onClick={onPlus}>
          {plusLabel}
        </button>
      </div>
    </div>
  )
}
