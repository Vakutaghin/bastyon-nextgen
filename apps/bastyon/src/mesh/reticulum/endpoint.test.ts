import { describe, expect, it } from 'vitest'
import { localAddress, validEndpoint } from './endpoint'

describe('Reticulum TCP profiles', () => {
  it('allows only explicit private, link-local or loopback IPv4 for local profiles', () => {
    for (const host of [
      '10.1.0.1',
      '172.16.2.1',
      '172.31.0.1',
      '192.168.1.1',
      '127.0.0.1',
      '169.254.3.12',
    ])
      expect(localAddress(host)).toBe(true)
    for (const host of [
      '',
      '0.0.0.0',
      '::',
      '172.15.0.1',
      '172.32.0.1',
      '192.168.256.0',
      '192.168.001.1',
      'host.test',
      '127.1',
      '1.1.1.1',
      '224.0.0.1',
    ]) {
      expect(validEndpoint('server', host, '4242', [])).toBe(false)
      expect(validEndpoint('modem', host, '4242', [])).toBe(false)
    }
  })

  it('rejects invalid ports, duplicate destinations and self connections', () => {
    const host = '192.168.1.3'
    expect(validEndpoint('server', host, '1024', [])).toBe(true)
    expect(validEndpoint('tcp', 'hub.test', '443', [])).toBe(true)
    for (const port of ['0', '1023', '1e4', '65536', '4242.0'])
      expect(validEndpoint('server', host, port, [])).toBe(false)
    for (const mode of ['tcp', 'server', 'modem'] as const)
      expect(validEndpoint(mode, host, '4242', [{ kind: 'modem', host, port: 4242 }])).toBe(false)
  })
})

// Research only. A private IP alone cannot identify the same modem after roaming.
// This session-only grant is deliberately absent from allowedInterfaces().
it('scopes a hypothetical modem exception to one endpoint and one network session', () => {
  const modem = { kind: 'modem' as const, host: '192.168.1.2', port: 4242 }
  let grant: { network: string; host: string; port: number } | null = null
  const connect = (network: string, choice: typeof modem, allowed: boolean) => {
    grant =
      allowed && network && validEndpoint('modem', choice.host, String(choice.port), [])
        ? { network, host: choice.host, port: choice.port }
        : null
  }
  const route = (network: string) => {
    if (!grant || network !== grant.network) grant = null
    const session = grant
    const list = [
      modem,
      { ...modem, port: 4243 },
      { kind: 'tcp', host: 'hub.test', port: 4242 },
      { kind: 'auto' },
    ]
    return list.filter(
      (i) => session && i.kind === 'modem' && i.host === session.host && i.port === session.port
    )
  }
  connect('a', modem, false)
  expect(route('a')).toEqual([])
  connect('a', modem, true)
  expect(route('a')).toEqual([modem])
  expect(route('b')).toEqual([])
  expect(route('a')).toEqual([])
  connect('a', modem, true)
  connect('a', modem, false)
  expect(route('a')).toEqual([])
  connect('a', { ...modem, host: 'public.test' }, true)
  expect(grant).toBeNull()
})
