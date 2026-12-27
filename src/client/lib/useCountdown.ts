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

  const active = !!endsAt && !!durationMs && durationMs > 0
  const remainingMs = active ? Math.max(0, endsAt! - (now + serverOffset)) : 0
  const expired = active && remainingMs === 0
  const secondsLeft = active ? Math.ceil(remainingMs / 1000) : 0
  const ratio = active ? Math.max(0, Math.min(1, remainingMs / durationMs!)) : 0

  useEffect(() => {
    if (!active || !expired || !endsAt) return
    if (firedForRef.current === endsAt) return
    firedForRef.current = endsAt
    onExpireRef.current?.()
  }, [active, expired, endsAt])

  if (!active) {
    return { active: false, secondsLeft: 0, ratio: 0, expired: false }
  }

  return { active: true, secondsLeft, ratio, expired }
}
