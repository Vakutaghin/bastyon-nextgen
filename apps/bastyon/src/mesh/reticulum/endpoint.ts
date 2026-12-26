import type { RnsInterface } from './rns-api'

/** Same literal IPv4 ranges as the Rust config. No host names or wildcard binds. */
export function localAddress(host: string): boolean {
  const octets = host.split('.')
  if (octets.length !== 4 || octets.some((o) => !/^(0|[1-9]\d{0,2})$/.test(o) || Number(o) > 255))
    return false
  const [a, b = 0] = octets.map(Number)
  return (
    a === 10 ||
    a === 127 ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31)
  )
}

export function validEndpoint(
  mode: 'tcp' | 'server' | 'modem',
  host: string,
  port: string,
  list: RnsInterface[]
): boolean {
  const p = Number(port)
  if (!/^\d{1,5}$/.test(port) || p < (mode === 'server' ? 1024 : 1) || p > 65535) return false
  if (mode === 'tcp' ? !/^[\w.:%-]{1,253}$/.test(host) : !localAddress(host)) return false
  return !list.some(
    (i) => 'host' in i && i.host.toLowerCase() === host.toLowerCase() && i.port === p
  )
}
