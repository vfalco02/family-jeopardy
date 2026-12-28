import { money } from '../../lib/format.js'
import type { ClientMsg } from '../../../shared/protocol.js'
import {
  DEFAULT_SETTINGS,
  type GameSettings,
  type GameState,
} from '../../../shared/types.js'

export function SettingsPanel({
  state,
  send,
  onClose,
}: {
  state: GameState
  send: (m: ClientMsg) => void
  onClose: () => void
}) {
  const s: GameSettings = { ...DEFAULT_SETTINGS, ...state.settings }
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

      <h2>Wager Mode, Shop &amp; Junior</h2>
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
          🏪 Power-Up Shop (Classic): {s.classicPowerUps ? 'ON' : 'OFF'}
        </button>
        <div className="status" style={{ padding: '2px 0' }}>
          Allow Brawl Coins &amp; Shop power-ups in Classic Mode.
        </div>
        <button
          type="button"
          className={s.boardSpaces ? 'toggle-on' : 'ghost'}
          onClick={() => update({ boardSpaces: !s.boardSpaces })}
        >
          🎲 Hidden board spaces: {s.boardSpaces ? 'ON' : 'OFF'}
        </button>
        <div className="status" style={{ padding: '2px 0' }}>
          Hide 5 secret bonus &amp; hazard tiles per round.
        </div>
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
