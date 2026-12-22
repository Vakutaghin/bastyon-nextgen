import { secp256k1 } from '@noble/curves/secp256k1'
import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDesktopAuth } from './auth'
import { newPhrase, recover } from '@nextgen/pocketnet/account/keys'
import { buildProfileTx } from '@nextgen/pocketnet/registration/profile-tx'
import { checkName, register } from './registration'
import type { Pending } from '@nextgen/pocketnet/registration'
import { vault } from './vault'

// Public BIP39 zero-entropy vector, as in NextGen key-generation.test.ts.
const phrase = 'abandon '.repeat(11) + 'about'
const address = 'PBXC5v3VYuYMCT5nQKNd1VJp2oMqccKtPy'
const coin = {
  txid: 'aa'.repeat(32),
  vout: 0,
  amount: 0.001,
  scriptPubKey: '76a91420277d6789a8d638339bdd85a87c07df996d23b788ac',
}
const ok = (data: unknown) => Response.json({ result: 'success', data })
const options = () => ({
  signal: new AbortController().signal,
  progress: vi.fn(),
  save: vi.fn(async () => {}),
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('Bastyon-compatible identity', () => {
  it('recovers the same account from a phrase, Pocketnet WIF and raw key', async () => {
    for (const value of [
      phrase.toUpperCase().replaceAll(' ', '  '),
      '622yeutvxWjezmcrPxh3Lcup1ezxWsy7mbGg6MvXPvJLuM4E5rpT',
      'ebb3082a71cf4b29239175619eb3e78a6316b6987ae2581c729706e1eae25ce4',
    ]) {
      expect((await recover(value)).address).toBe(address)
    }
    const ru = await recover('абажур '.repeat(11) + 'абордаж')
    expect(bytesToHex(ru.publicKey)).toBe(
      '0272f98891704a25f3d733b26c40a55ff2f943d20fee5753e99e1f681348711325'
    )
    const generated = newPhrase()
    expect(generated.split(' ')).toHaveLength(12)
    expect((await recover(generated)).address).toMatch(/^P/)
  })

  it('rejects invalid checksums, scalars and arbitrary data locally', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    for (const invalid of [
      'abandon '.repeat(12),
      '00'.repeat(32),
      'ff'.repeat(32),
      '622yeutvxWjezmcrPxh3Lcup1ezxWsy7mbGg6MvXPvJLuM4E5rpX',
      'https://example.org',
    ]) {
      await expect(recover(invalid)).rejects.toThrow('invalidKey')
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('signs app-scoped auth only during a session and forgets the signer on logout', async () => {
    const auth = createDesktopAuth()
    const save = vi.spyOn(vault, 'save')
    await auth.start(phrase, false)
    expect(save).not.toHaveBeenCalled()
    expect(auth.address).toBe(address)
    const sig = auth.sign('auth', 'barteron.pocketnet.app')
    expect(
      sig.nonce.endsWith(',exp=360,s=' + bytesToHex(utf8ToBytes('auth/barteron.pocketnet.app')))
    ).toBe(true)
    expect(
      secp256k1.verify(
        hexToBytes(sig.signature),
        sha256(utf8ToBytes(sig.nonce)),
        hexToBytes(sig.pubkey)
      )
    ).toBe(true)
    expect(() => auth.sign('arbitrary', 'x')).toThrow('unsupported_signature')
    await auth.clear()
    expect(auth.address).toBeUndefined()
    expect(() => auth.sign('auth', 'x')).toThrow('not_authenticated')
  })

  it('requires a retry or explicit deletion after a failed restore', async () => {
    const auth = createDesktopAuth()
    vi.spyOn(vault, 'load').mockRejectedValueOnce(new Error('busy')).mockResolvedValue(undefined)
    const remove = vi
      .spyOn(vault, 'clear')
      .mockRejectedValueOnce(new Error('busy'))
      .mockResolvedValue(undefined)
    await auth.restore()
    await expect(auth.start(phrase, false)).rejects.toThrow('storage')
    await expect(auth.clear()).rejects.toThrow('storage')
    expect(auth.restoreFailed).toBe(true)
    await auth.clear()
    expect(remove).toHaveBeenCalledTimes(2)
    await auth.start(phrase, false)
    await auth.clear()
    await auth.restore()
    expect(auth.address).toBeUndefined()
  })

  it('resumes a temporary registration only with the same key and checks the chain before sending', async () => {
    const save = vi.spyOn(vault, 'save')
    const first = createDesktopAuth()
    await first.start(phrase, false, { name: 'ResumeMe', language: 'ru' })
    const other = createDesktopAuth()
    await other.start('01'.repeat(32), false)
    expect(other.pendingName).toBeUndefined()
    const next = createDesktopAuth()
    await next.start(phrase, false)
    expect(next.pendingName).toBe('ResumeMe')
    expect(next.address).toBeUndefined()
    const fetcher = vi.fn(async () => ok([{ address }]))
    vi.stubGlobal('fetch', fetcher)
    await next.resume('ResumeMe', options())
    expect(next.address).toBe(address)
    expect(fetcher).toHaveBeenCalledOnce()
    expect(save).not.toHaveBeenCalled()
    const last = createDesktopAuth()
    await last.start(phrase, false)
    expect(last.pendingName).toBeUndefined()
  })

  it('storage refusal does not silently sign in or prevent a session without persistence', async () => {
    const auth = createDesktopAuth()
    vi.spyOn(vault, 'save').mockRejectedValue(new Error('blocked'))
    await expect(auth.start(phrase, true)).rejects.toThrow('storage')
    expect(auth.address).toBeUndefined()
    await auth.start(phrase, false)
    expect(auth.address).toBe(address)
  })
})

describe('desktop registration', () => {
  it('matches a transaction from NextGen btc17 with identical time, keys, name and funding', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1700000000000)
    const identity = await recover(phrase)
    const tx = buildProfileTx(identity, coin, 'BarterTest', 'ru')
    expect(tx.txid).toBe('8d9d46d64b6ddcfdd3b55ceb277faf049e7479b3942aae2689c65a8c107cb48e')
    expect(tx.message.k.split(',')).toHaveLength(12)
    for (const bad of [
      { scriptPubKey: '00' },
      { coinbase: true },
      { amount: -1 },
      { spent: true },
    ]) {
      expect(() => buildProfileTx(identity, { ...coin, ...bad }, 'BarterTest', 'ru')).toThrow(
        'badFunding'
      )
    }
  })

  it('checks reserved names and existing owners before funding', async () => {
    const fetcher = vi.fn(async () => ok([{ address: 'other' }]))
    vi.stubGlobal('fetch', fetcher)
    await expect(checkName('Bast_yon')).rejects.toThrow('invalidName')
    await expect(checkName('Taken')).rejects.toThrow('taken')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('keeps captcha and funding on the selected proxy, sends only signed public data and resumes confirmation', async () => {
    const identity = await recover(phrase)
    let confirmed = false
    const paths: string[] = []
    const pending: Pending = { name: 'BarterTest', language: 'ru' }
    const opts = options()
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const { pathname, hostname } = new URL(url)
      const body = JSON.parse(String(init.body))
      paths.push(pathname)
      expect(init.body).not.toContain('abandon')
      if (pathname === '/info')
        return ok({
          info: {
            wallet: {
              addresses: { registration: { ready: hostname.startsWith('2.'), unspents: 1 } },
            },
          },
        })
      if (body.method === 'getuserprofile') return ok(confirmed ? [{ address }] : [])
      if (body.method === 'txunspent') return ok([coin])
      expect(hostname).toBe('2.pocketnet.app')
      expect(body.signature.address).toBe(address)
      if (pathname === '/captcha') return ok({ id: 'test', img: '<svg/>' })
      if (pathname === '/makecaptcha') return ok({ id: 'test', done: true })
      if (pathname === '/free/balance') return ok({ action: 'added' })
      expect(body.parameters[2]).toBe('userInfo')
      expect(body.parameters[1].n).toBe('BarterTest')
      confirmed = true
      return ok(pending.tx!.txid)
    })
    const challenge = await register(identity, pending, opts)
    expect(challenge?.id).toBe('test')
    expect(paths).not.toContain('/free/balance')
    await register(identity, pending, { ...opts, answer: { challenge: challenge!, text: '123' } })
    expect(pending.sent).toBe(true)
    await register(identity, pending, opts)
    expect(paths.filter((p) => p === '/rpc/sendrawtransactionwithmessage')).toHaveLength(1)
    expect(paths.filter((p) => p === '/free/balance')).toHaveLength(1)
  })

  it('retains the exact signed transaction after timeout and the funded address on name rejection', async () => {
    const identity = await recover(phrase)
    const pending: Pending = { name: 'Example', language: 'en', funded: true }
    const sent: string[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      if (body.method === 'getuserprofile') return ok([])
      if (body.method === 'txunspent') return ok([coin])
      if (body.method === 'getrawtransaction')
        return Response.json({ error: { code: -5 } }, { status: 500 })
      sent.push(body.parameters[0])
      if (sent.length === 1) throw new Error('timeout')
      return Response.json({ error: { code: 18 } }, { status: 500 })
    })
    await expect(register(identity, pending, options())).rejects.toThrow('timeout')
    expect(sent).toEqual([pending.tx?.hex])
    await expect(register(identity, pending, options())).rejects.toThrow('taken')
    expect(sent[1]).toBe(sent[0])
    expect(pending.tx).toBeUndefined()
    expect(pending.funded).toBe(true)
  })
})

it('ignores a restore completed after explicit logout', async () => {
  const auth = createDesktopAuth()
  let finish!: (login: { secret: string }) => void
  vi.spyOn(vault, 'load').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const clear = vi.spyOn(vault, 'clear').mockResolvedValue()
  const pending = auth.restore()
  await auth.clear()
  finish({ secret: phrase })
  await pending
  expect(clear).toHaveBeenCalledOnce()
  expect(auth.address).toBeUndefined()
})

it('retries reading a remembered registration without replacing the saved login', async () => {
  const auth = createDesktopAuth()
  vi.spyOn(vault, 'load')
    .mockRejectedValueOnce(new Error('busy'))
    .mockResolvedValueOnce({ secret: phrase, pending: { name: 'Example', language: 'ru' } })
  const save = vi.spyOn(vault, 'save')
  await auth.restore()
  expect(auth.restoreFailed).toBe(true)
  await auth.restore()
  expect(auth.restoreFailed).toBe(false)
  expect(auth.pendingName).toBe('Example')
  expect(save).not.toHaveBeenCalled()
})

describe('session and registration boundaries', () => {
  it('drains a late vault write before deleting the session on logout', async () => {
    const auth = createDesktopAuth()
    let finish!: () => void
    const save = vi.spyOn(vault, 'save').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const remove = vi.spyOn(vault, 'clear').mockResolvedValue()
    const starting = auth.start(phrase, true)
    await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
    await expect(auth.start(phrase, true)).rejects.toThrow('active')
    const logout = auth.clear()
    expect(remove).not.toHaveBeenCalled()
    finish()
    await expect(starting).rejects.toThrow()
    await logout
    expect(remove).toHaveBeenCalledOnce()
    expect(auth.address).toBeUndefined()
  })

  it('retains a temporary checkpoint when promotion to a remembered session fails', async () => {
    const first = createDesktopAuth()
    await first.start(phrase, false, { name: 'Trial', language: 'en' })
    const key = Object.keys(localStorage).find((key) => key.startsWith('registration:'))!
    const encrypted = localStorage.getItem(key)!
    expect(encrypted).toMatch(/^[a-f0-9]+$/)
    vi.spyOn(vault, 'save').mockRejectedValue(new Error('busy'))
    const next = createDesktopAuth()
    await expect(next.start(phrase, true)).rejects.toThrow('storage')
    expect(localStorage.getItem(key)).toBe(encrypted)
    await next.start(phrase, false)
    expect(next.pendingName).toBe('Trial')
    await next.clear()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('cancels registration on logout and refuses simultaneous submissions', async () => {
    const auth = createDesktopAuth()
    await auth.start(phrase, false, { name: 'Trial', language: 'en', funded: true })
    const fetcher = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init.signal!.addEventListener('abort', () => reject(new Error('aborted')))
        })
    )
    vi.stubGlobal('fetch', fetcher)
    const submitting = auth.resume('Trial', options())
    await expect(auth.resume('Trial', options())).rejects.toThrow('active')
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce())
    const logout = auth.clear()
    await expect(submitting).rejects.toThrow()
    await logout
    expect(fetcher).toHaveBeenCalledOnce()
    expect(auth.pendingName).toBeUndefined()
    expect(auth.address).toBeUndefined()
  })

  it('does not broadcast when the signed checkpoint cannot be saved', async () => {
    const identity = await recover(phrase)
    const pending: Pending = { name: 'Trial', language: 'en', funded: true }
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const { method } = JSON.parse(String(init.body))
      return ok(method === 'txunspent' ? [coin] : [])
    })
    vi.stubGlobal('fetch', fetcher)
    const opts = options()
    opts.save.mockRejectedValue(new Error('storage'))
    await expect(register(identity, pending, opts)).rejects.toThrow('storage')
    expect(pending.tx).toBeUndefined()
    expect(fetcher).toHaveBeenCalledTimes(2)
    identity.destroy()
  })

  it('does not replay if the transaction lookup is unavailable or ambiguous', async () => {
    const identity = await recover(phrase)
    const tx = buildProfileTx(identity, coin, 'Trial', 'ru')
    const pending: Pending = { name: 'Trial', language: 'ru', funded: true, tx }
    const methods: string[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const { method } = JSON.parse(String(init.body))
      methods.push(method)
      if (method === 'getuserprofile') return ok([])
      if (methods.length === 2) return ok({ txid: 'unrelated' })
      return Response.json({ error: { code: 403 } }, { status: 403 })
    })
    await expect(register(identity, pending, options())).rejects.toThrow('waiting')
    await expect(register(identity, pending, options())).rejects.toMatchObject({ code: 403 })
    expect(methods).toEqual([
      'getuserprofile',
      'getrawtransaction',
      'getuserprofile',
      'getrawtransaction',
    ])
    expect(pending.tx).toBe(tx)
    identity.destroy()
  })

  it('checks coins before requesting funding again after a restart', async () => {
    const identity = await recover(phrase)
    const pending: Pending = { name: 'Trial', language: 'ru' }
    let funding = 0
    let sent = 0
    let saved: Pending | undefined
    const opts = {
      ...options(),
      save: async () => {
        saved = structuredClone(pending)
      },
    }
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const { pathname, hostname } = new URL(url)
      const body = JSON.parse(String(init.body))
      if (pathname === '/info')
        return ok({
          info: {
            wallet: {
              addresses: { registration: { ready: hostname.startsWith('2.'), unspents: 1 } },
            },
          },
        })
      if (pathname === '/captcha') return ok({ id: 'demo', done: true })
      if (pathname === '/free/balance') {
        funding++
        throw new Error('offline')
      }
      if (body.method === 'getuserprofile') return ok(sent ? [{ address }] : [])
      if (body.method === 'txunspent') return ok([coin])
      if (body.method === 'sendrawtransactionwithmessage') {
        sent++
        return ok(saved?.tx?.txid)
      }
      throw new Error('unexpected')
    })
    await expect(register(identity, pending, opts)).rejects.toThrow('offline')
    expect(saved?.host).toBe('2.pocketnet.app')
    await register(identity, saved!, options())
    expect([funding, sent]).toEqual([1, 1])
    identity.destroy()
  })
})
