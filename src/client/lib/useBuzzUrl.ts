import { useEffect, useState } from 'react'

/**
 * Returns a phone-reachable origin. When opened on `localhost`, swaps in the
 * Mac's LAN IP from `/api/health` so phones on Wi-Fi can scan and reach it.
 */
export function useAppOrigin(): string {
  const [origin, setOrigin] = useState(() => location.origin)

  useEffect(() => {
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    if (!isLocal) return
    let cancelled = false
    fetch('/api/health')
      .then((r) => r.json())
      .then((data: { lanIp?: string }) => {
        if (cancelled || !data.lanIp || data.lanIp === 'localhost') return
        const port = location.port ? `:${location.port}` : ''
        setOrigin(`${location.protocol}//${data.lanIp}${port}`)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  return origin
}

export function useBuzzUrl(): string {
  return `${useAppOrigin()}/buzz`
}
