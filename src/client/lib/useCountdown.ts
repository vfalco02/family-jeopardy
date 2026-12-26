import { useEffect, useRef, useState } from 'react'

export type Countdown = {
  active: boolean
  secondsLeft: number
  /** 1 -> 0 progress ratio */
  ratio: number
  expired: boolean
}

export function useCountdown(
  endsAt: number | null | undefined,
  durationMs: number | null | undefined,
  onExpire?: () => void,
  serverOffset = 0,
): Countdown {
  const [now, setNow] = useState(() => Date.now())
  const firedForRef = useRef<number | null>(null)
  const onExpireRef = useRef(onExpire)
  onExpireRef.current = onExpire

  useEffect(() => {
    if (!endsAt) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 80)
    return () => clearInterval(id)
  }, [endsAt])

  if (!endsAt || !durationMs || durationMs <= 0) {
    return { active: false, secondsLeft: 0, ratio: 0, expired: false }
  }

  const remainingMs = Math.max(0, endsAt - (now + serverOffset))
  const expired = remainingMs === 0
  const secondsLeft = Math.ceil(remainingMs / 1000)
  const ratio = Math.max(0, Math.min(1, remainingMs / durationMs))

  if (expired && firedForRef.current !== endsAt) {
    firedForRef.current = endsAt
    queueMicrotask(() => onExpireRef.current?.())
  }

  return { active: true, secondsLeft, ratio, expired }
}
