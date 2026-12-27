import { useEffect, useState } from 'react'

/**
 * Smoothly ticks a local clock while an early-buzz freeze window is active,
 * stopping automatically once `untilServerMs` passes.
 */
export function useFreezeClock(
  untilServerMs: number,
  serverOffset: number,
  intervalMs = 50,
): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!untilServerMs) return
    const tick = () => setNow(Date.now())
    tick()
    if (untilServerMs <= Date.now() + serverOffset) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t + serverOffset >= untilServerMs) clearInterval(id)
    }, intervalMs)
    return () => clearInterval(id)
  }, [untilServerMs, serverOffset, intervalMs])

  return now
}
