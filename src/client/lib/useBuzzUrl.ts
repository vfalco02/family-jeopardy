import { useEffect, useState } from 'react'

/**
 * Returns a phone-reachable `/buzz` URL. When the screen is opened on
 * `localhost`, swaps in the Mac's LAN IP from `/api/health` so phones on Wi-Fi
 * can actually scan and reach it.
 */
export function useBuzzUrl(): string {
  const [url, setUrl] = useState(() => `${location.origin}/buzz`)

  useEffect(() => {
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    if (!isLocal) return
    let cancelled = false
    fetch('/api/health')
      .then((r) => r.json())
      .then((data: { lanIp?: string }) => {
        if (cancelled || !data.lanIp || data.lanIp === 'localhost') return
        const port = location.port ? `:${location.port}` : ''
        setUrl(`${location.protocol}//${data.lanIp}${port}/buzz`)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  return url
}
