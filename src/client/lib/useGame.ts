import { useCallback, useEffect, useRef, useState } from 'react'
import type { ClientMsg, ServerMsg } from '../../shared/protocol.js'
import type { CatalogEntry, CatalogFinal, GameState, PublicState } from '../../shared/types.js'

type Status = 'connecting' | 'open' | 'denied' | 'closed'

/**
 * One socket per screen, with reconnect — the TV will suspend the page and we
 * want it to come back on its own rather than needing the remote.
 */
export function useGame<S extends GameState | PublicState>(
  role: 'board' | 'host' | 'player',
  pin: string,
  onJoined?: (playerId: string) => void,
) {
  const [state, setState] = useState<S | null>(null)
  const [catalog, setCatalog] = useState<{
    categories: CatalogEntry[]
    finals: CatalogFinal[]
  } | null>(null)
  const [canUndo, setCanUndo] = useState(false)
  const [onlineIds, setOnlineIds] = useState<string[]>([])
  const [onlineMembers, setOnlineMembers] = useState<Record<string, string[]>>({})
  const [serverOffset, setServerOffset] = useState(0)
  const [status, setStatus] = useState<Status>('connecting')
  const [denyReason, setDenyReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const ws = useRef<WebSocket | null>(null)
  const buildIdRef = useRef<string | null>(null)
  const onJoinedRef = useRef(onJoined)
  onJoinedRef.current = onJoined

  useEffect(() => {
    let closed = false
    let retry: ReturnType<typeof setTimeout>
    let attempt = 0

    const open = () => {
      if (closed) return
      const proto = location.protocol === 'https:' ? 'wss' : 'ws'
      const sock = new WebSocket(`${proto}://${location.host}/ws`)
      ws.current = sock

      sock.onopen = () => {
        attempt = 0
        setStatus('open')
        sock.send(JSON.stringify(role === 'host' ? { t: 'hello', role, pin } : { t: 'hello', role }))
      }
      sock.onmessage = (e) => {
        const msg: ServerMsg = JSON.parse(e.data)
        if (msg.t === 'state') {
          if (msg.buildId && msg.buildId !== 'dev') {
            if (buildIdRef.current && buildIdRef.current !== msg.buildId) {
              window.location.reload()
              return
            }
            buildIdRef.current = msg.buildId
          }
          setState(msg.state as S)
          setCanUndo(msg.canUndo)
          setOnlineIds(msg.onlineIds ?? [])
          setOnlineMembers(msg.onlineMembers ?? {})
          if (typeof msg.serverNow === 'number') setServerOffset(msg.serverNow - Date.now())
        } else if (msg.t === 'catalog') {
          setCatalog({ categories: msg.categories, finals: msg.finals })
        } else if (msg.t === 'joined') {
          onJoinedRef.current?.(msg.playerId)
        } else if (msg.t === 'denied') {
          setStatus('denied')
          setDenyReason(msg.reason)
        } else if (msg.t === 'error') {
          setError(msg.message)
        }
      }
      sock.onclose = () => {
        if (closed) return
        setStatus('closed')
        retry = setTimeout(open, Math.min(1000 * 2 ** attempt++, 10_000))
      }
    }

    open()
    return () => {
      closed = true
      clearTimeout(retry)
      ws.current?.close()
    }
  }, [role, pin])

  useEffect(() => {
    if (!error) return
    const id = setTimeout(() => setError(null), 4500)
    return () => clearTimeout(id)
  }, [error])

  const send = useCallback((msg: ClientMsg) => {
    const sock = ws.current
    if (sock?.readyState === WebSocket.OPEN) sock.send(JSON.stringify(msg))
  }, [])

  return {
    state,
    catalog,
    canUndo,
    onlineIds,
    onlineMembers,
    serverOffset,
    status,
    denyReason,
    error,
    clearError: () => setError(null),
    send,
  }
}
