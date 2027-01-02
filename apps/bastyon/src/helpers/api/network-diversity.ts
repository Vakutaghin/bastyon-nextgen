/** Round-robin groups, preserving preference order within each group. */
export function spreadByNetwork<T>(items: T[], group: (item: T) => string): T[] {
  const seen = new Map<string, number>()
  return items
    .map((item) => {
      const key = group(item)
      const rank = seen.get(key) ?? 0
      seen.set(key, rank + 1)
      return { item, rank }
    })
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => entry.item)
}

export function subnet(ip: string) {
  return ip.slice(0, ip.lastIndexOf('.'))
}

// Shared addresses observed 2027-01-02. Ordering hints only, never drop
// endpoints, replace TLS names or do local DNS lookups on a Tor connection.
export function proxyGroup({ host }: { host: string }) {
  if (host === '2.pocketnet.app') return '1.pocketnet.app'
  if (host === '6.pocketnet.app') return '5.pocketnet.app'
  return /^\d+\.\d+\.\d+\.\d+$/.test(host) ? subnet(host) : host
}
