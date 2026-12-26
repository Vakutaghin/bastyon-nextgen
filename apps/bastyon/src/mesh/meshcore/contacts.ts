import { utf8Length } from '../bytes'
import type { McContact } from './codec'
import { OUT_PATH_UNKNOWN } from './constants'

export type ContactCard = Pick<McContact, 'name' | 'type' | 'publicKey'>

export function validName(value: string) {
  return (
    value.trim() !== '' &&
    utf8Length(value) <= 31 &&
    !/[\p{Cc}\u202a-\u202e\u2066-\u2069\ufffd]/u.test(value)
  )
}

// https://docs.meshcore.io/qr_codes/ - only the three public fields, no path or location.
export function contactLink({ name, publicKey, type }: ContactCard): string {
  return (
    'meshcore://contact/add?' +
    new URLSearchParams({ name, public_key: publicKey, type: String(type) })
  )
}

export function parseContact(input: string): ContactCard | null {
  const text = input.trim()
  if (
    text.length > 640 ||
    !/^meshcore:\/\/contact\/add\?[^#\r\n]+$/.test(text) ||
    /%(?![\da-f]{2})/i.test(text)
  )
    return null
  const params = new URLSearchParams(text.slice(text.indexOf('?') + 1))
  const name = params.get('name')?.trim() ?? ''
  const publicKey = params.get('public_key')?.toLowerCase() ?? ''
  const type = params.get('type') ?? ''
  if (
    [...params].length !== 3 ||
    !validName(name) ||
    !/^[a-f0-9]{64}$/.test(publicKey) ||
    /^0+$/.test(publicKey) ||
    !/^[1-4]$/.test(type)
  )
    return null
  return { name, publicKey, type: Number(type) }
}

export function contactState(card: ContactCard, self: string, contacts: Iterable<McContact>) {
  if (card.publicKey === self) return 'conflict'
  let duplicate = false
  for (const c of contacts) {
    if (!c.publicKey.startsWith(card.publicKey.slice(0, 12))) continue
    if (c.publicKey !== card.publicKey) return 'ambiguous'
    if (c.type !== card.type || c.name !== card.name) return 'conflict'
    duplicate = true
  }
  return duplicate ? 'duplicate' : 'new'
}

export function newContact({ name, publicKey, type }: ContactCard): McContact {
  return {
    name,
    publicKey,
    type,
    flags: 0,
    outPathLen: OUT_PATH_UNKNOWN,
    lastAdvert: 0,
    lat: null,
    lon: null,
    lastMod: 0,
  }
}

export function pathNodes(contact: McContact, contacts: readonly McContact[], now: number) {
  const path = contact.outPath
  if (!path || contact.outPathLen === OUT_PATH_UNKNOWN) return null
  const stale = !contact.lastMod || now - contact.lastMod > 86400 || contact.lastMod > now + 300
  const hops = path.map((prefix) => {
    const matches = contacts.filter((c) => c.publicKey.startsWith(prefix))
    return {
      prefix,
      peer: matches.length === 1 ? matches[0] : undefined,
      ambiguous: matches.length > 1,
    }
  })
  return { stale, hops }
}
