// Lab only. No radio adapter, account keys or application send path.
// The two endpoints have compared a fingerprint over a separate trusted channel.
import { describe, expect, it } from 'vitest'
import { fromBase64, toBase64, toHex, utf8Length } from '../bytes'
import { MAX_TEXT_LEN } from '../meshcore/constants'
import { MAX_TEXT_BYTES } from '../meshtastic/constants'

const encode = (text: string) => new TextEncoder().encode(text)
const fresh = () => crypto.getRandomValues(new Uint8Array(32))
const fingerprint = async (raw: ReturnType<typeof fresh>) =>
  toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)))

async function session(
  raw: ReturnType<typeof fresh>,
  trusted: string,
  versions: number[],
  limit: number
) {
  if (!versions.includes(1) || !trusted || (await fingerprint(raw)) !== trusted) return null
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  // B1.<96-bit nonce>.<index><count>.<base64 slice>
  const capacity = Math.floor((limit - 22) / 4) * 4
  function parameters(id: string, count: number) {
    return {
      name: 'AES-GCM',
      iv: new Uint8Array(fromBase64(id)),
      additionalData: encode(JSON.stringify(['B1', limit, 'Alice', 'Bob', count])),
    }
  }
  return {
    async seal(text: string) {
      const bytes = encode(text)
      const count = Math.ceil((4 * Math.ceil((bytes.length + 16) / 3)) / capacity)
      if (count > 9) throw new Error('too long')
      const id = toBase64(crypto.getRandomValues(new Uint8Array(12)))
      const encrypted = await crypto.subtle.encrypt(parameters(id, count), key, bytes)
      const body = toBase64(new Uint8Array(encrypted))
      return Array.from(
        { length: count },
        (_, i) => `B1.${id}.${i}${count}.${body.slice(i * capacity, (i + 1) * capacity)}`
      )
    },
    async open(frames: string[], seen: Set<string>) {
      if (!frames.length || frames.length > 9) throw new Error('count')
      const id = frames[0]!.split('.')[1]
      if (!id || !/^[A-Za-z0-9+/]{16}$/.test(id)) throw new Error('nonce')
      const parts = new Map<number, string>()
      for (const frame of frames) {
        const [version, nonce, position, body, extra] = frame.split('.')
        const index = Number(position?.[0])
        if (
          frame.length > limit ||
          version !== 'B1' ||
          nonce !== id ||
          extra !== undefined ||
          !body ||
          !/^[0-8][1-9]$/.test(position ?? '') ||
          Number(position?.[1]) !== frames.length ||
          index >= frames.length ||
          parts.has(index)
        )
          throw new Error('fragment')
        parts.set(index, body)
      }
      const encoded = frames.map((_, i) => parts.get(i)).join('')
      const bytes = await crypto.subtle.decrypt(
        parameters(id, frames.length),
        key,
        new Uint8Array(fromBase64(encoded))
      )
      const token = trusted + '.' + id
      if (seen.has(token)) throw new Error('replay')
      seen.add(token)
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    },
  }
}

async function send(draft: string, link: Awaited<ReturnType<typeof session>>) {
  try {
    if (link) return { draft: '', frames: await link.seal(draft) }
  } catch {
    // A failed protected send cannot become a plaintext radio message.
  }
  return { draft, frames: [] }
}

describe.each([
  [MAX_TEXT_LEN, 86],
  [MAX_TEXT_BYTES, 116],
] as const)('protected radio experiment, %i bytes', (limit, one) => {
  it('keeps drafts for legacy clients, missing confirmation, key changes and oversize messages', async () => {
    const raw = fresh()
    const pin = await fingerprint(raw)
    for (const link of [
      await session(raw, pin, [], limit),
      await session(raw, pin, [2], limit),
      await session(raw, '', [1], limit),
      await session(fresh(), pin, [1], limit),
    ]) {
      expect(await send('private', link)).toEqual({ draft: 'private', frames: [] })
    }
    const draft = 'x'.repeat(1200)
    expect(await send(draft, await session(raw, pin, [1], limit))).toEqual({ draft, frames: [] })
  })

  it('measures the single-frame boundary and reassembles UTF-8 out of order', async () => {
    const raw = fresh()
    const pin = await fingerprint(raw)
    const sender = (await session(raw, pin, [1, 2], limit))!
    const receiver = (await session(raw, pin, [1], limit))!
    for (const size of [one - 1, one, one + 1, 400]) {
      const text = 'я'.repeat(Math.floor(size / 2)) + 'x'.repeat(size % 2)
      const frames = (await send(text, sender)).frames
      expect(frames).toHaveLength(size <= one ? 1 : size === 400 ? (limit === 160 ? 5 : 4) : 2)
      expect(frames.every((f) => utf8Length(f) <= limit && !f.includes('я'))).toBe(true)
      expect(await receiver.open(frames.reverse(), new Set())).toBe(text)
    }
  })

  it('rejects partial, mixed, altered and repeated frames, including after a key change', async () => {
    const raw = fresh()
    const pin = await fingerprint(raw)
    const link = (await session(raw, pin, [1], limit))!
    const text = 'x'.repeat(one + 1)
    const [a, b] = (await link.seal(text)) as [string, string]
    const seen = new Set<string>()
    const changed = a.slice(0, 22) + (a[22] === 'A' ? 'B' : 'A') + a.slice(23)
    for (const bad of [
      [a],
      [a, a],
      [a, (await link.seal(text))[1]!],
      [changed, b],
      [a.replace('B1.', 'B2.'), b],
    ]) {
      await expect(link.open(bad, seen)).rejects.toThrow()
    }
    expect(seen.size).toBe(0)
    const results = await Promise.allSettled([link.open([a, b], seen), link.open([b, a], seen)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const restored = (await session(raw, pin, [1], limit))!
    await expect(restored.open([a, b], new Set(seen))).rejects.toThrow('replay')
    const next = fresh()
    const rotated = (await session(next, await fingerprint(next), [1], limit))!
    await expect(rotated.open([a, b], new Set())).rejects.toThrow()
    expect(await rotated.open(await rotated.seal(text), new Set())).toBe(text)
  })
})
