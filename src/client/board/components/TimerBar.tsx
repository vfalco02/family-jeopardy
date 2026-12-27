import type { Countdown } from '../../lib/useCountdown.js'

export function TimerBar({ countdown }: { countdown: Countdown }) {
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
