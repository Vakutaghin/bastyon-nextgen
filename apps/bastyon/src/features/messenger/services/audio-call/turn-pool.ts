// The Matrix session owns credentials. Remember only the advertised URI of
// a relay, never its credentials, a candidate, or the user's network address.
const GOOD_MS = 10 * 60_000
const RETRY_MS = 60_000

export function turnTransport(url: string) {
  if (/^turns:[^/?]+:443(?:\?transport=tcp)?$/i.test(url)) return 'tls443'
  if (/^turns:[^/?]+(?:\?transport=tcp)?$/i.test(url)) return 'tls'
  if (/^turn:[^/?]+:443\?transport=tcp$/i.test(url)) return 'tcp443'
  if (/^turn:[^/?]+\?transport=tcp$/i.test(url)) return 'tcp'
  if (/^turn:[^/?]+(?:\?transport=udp)?$/i.test(url)) return 'udp'
}

export function createTurnPool() {
  const history = new Map<string, { ok: boolean; until: number }>()
  function remember(url: string, ok: boolean) {
    if (history.size >= 128 && !history.has(url)) history.delete(history.keys().next().value!)
    history.set(url, { ok, until: Date.now() + (ok ? GOOD_MS : RETRY_MS) })
  }

  // Let the browser race candidates in the call's own ICE gathering. This
  // needs no extra peer, microphone or wait before ringing. Include backups
  // per transport, even when Matrix lists dozens of UDP entries first.
  function select(servers: RTCIceServer[], tried = new Set<string>()) {
    const now = Date.now()
    for (const [url, entry] of history) if (entry.until <= now) history.delete(url)
    const urls = [...new Set(servers.flatMap((s) => [s.urls].flat()))]
    const available = urls.filter((url) => turnTransport(url) && history.get(url)?.ok !== false)
    const choices = available.length ? available : urls.filter(turnTransport)
    const rank = (url: string) => (tried.has(url) ? 2 : 0) + (history.get(url)?.ok ? 0 : 1)
    choices.sort((a, b) => rank(a) - rank(b))
    const counts = new Map<string, number>()
    const selected = choices.filter((url) => {
      const kind = turnTransport(url)!
      const n = counts.get(kind) ?? 0
      counts.set(kind, n + 1)
      return n < 2
    })
    return servers.flatMap((s) => {
      const original = [s.urls].flat()
      const keep = [
        ...original.filter((u) => !turnTransport(u)),
        ...selected.filter((u) => original.includes(u)),
      ]
      if (!keep.length) return []
      return [
        keep.every((u, i) => u === original[i]) && keep.length === original.length
          ? s
          : { ...s, urls: keep },
      ]
    })
  }
  return { select, remember, clear: () => history.clear() }
}

export type TurnPool = ReturnType<typeof createTurnPool>

// Avoid restarting on bandwidth/RTT changes from the Network Information API.
export function watchNetworkChange(changed: () => void) {
  const connection = (navigator as Navigator & { connection?: EventTarget & { type?: string } })
    .connection
  let type = connection?.type
  const onType = () => {
    const next = connection?.type
    if (next === type || !next) return
    type = next
    if (next !== 'none') changed()
  }
  connection?.addEventListener?.('change', onType)
  window.addEventListener('online', changed)
  return () => {
    connection?.removeEventListener?.('change', onType)
    window.removeEventListener('online', changed)
  }
}
