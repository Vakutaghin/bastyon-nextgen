import {
  channelIdOf,
  channelKindOf,
  displayChannelName,
  effectivePsk,
  isUnencrypted,
  validChannel,
} from './channels'
import { MeshtasticError } from './client'
import type { ChannelSetShare, MtLoRa } from './codec'
import { CHANNEL_SLOTS } from './constants'
import type { MtSessionChannel } from './session'

export type ChannelMode = 'add' | 'replace'
export interface ChannelPlan {
  rows: Array<{
    index: number
    name: string
    kind: 'public' | 'private' | 'unencrypted'
    same: boolean
  }>
  changes: Array<{
    index: number
    name: string
    psk: Uint8Array
    role: 'primary' | 'secondary' | 'disabled'
  }>
  removed: string[]
}

function fail(reason: string): never {
  throw new MeshtasticError('rejected', reason)
}

/** Validate the whole set first. Never activate position sharing or MQTT from a link. */
export async function planChannels(
  current: MtSessionChannel[],
  lora: MtLoRa | null,
  share: ChannelSetShare,
  mode: ChannelMode
): Promise<ChannelPlan> {
  const replace = mode === 'replace'
  const plan: ChannelPlan = { rows: [], changes: [], removed: [] }
  const free = Array.from({ length: CHANNEL_SLOTS - 1 }, (_, i) => i + 1).filter(
    (i) => !current.some((c) => c.index === i)
  )
  if (!share.channels.length) fail('bad_channel_link')
  if (share.channels.length > CHANNEL_SLOTS) fail('channels_full')
  const primary = share.channels[0]!.psk
  const names = new Map<string, string>()
  for (const [i, c] of share.channels.entries()) {
    if (!validChannel(c.name, c.psk)) fail('bad_channel_link')
    const name =
      c.name || displayChannelName({ role: 'primary', name: '', index: 0 }, share.lora ?? lora)
    const key = effectivePsk({ role: i === 0 ? 'primary' : 'secondary', psk: c.psk }, primary)
    const id = await channelIdOf(name, key)
    const normalized = name.toLowerCase()
    if (names.has(normalized)) {
      if (replace || names.get(normalized) !== id) fail('channel_conflict')
      continue
    }
    names.set(normalized, id)
    const known = current.find((x) => x.id === id)
    if (!replace && !known && current.some((x) => x.name.toLowerCase() === normalized))
      fail('channel_conflict')
    const index = replace ? i : (known?.index ?? free.shift())
    if (index === undefined) fail('channels_full')
    const inherited = known?.role === 'secondary' && !known.psk.length
    const same =
      known?.index === index && !(replace && inherited && plan.changes.some((c) => c.index === 0))
    plan.rows.push({
      index,
      name,
      kind: isUnencrypted(key) ? 'unencrypted' : channelKindOf(key),
      same,
    })
    if (same) continue
    // A secondary with empty key inherits the *source* primary. Encode "no encryption" explicitly.
    const psk = index && !key.length ? Uint8Array.of(0) : key
    const rawName =
      !index &&
      !c.name &&
      name === displayChannelName({ role: 'primary', name: '', index: 0 }, lora)
        ? ''
        : name
    if (!validChannel(rawName, psk)) fail('bad_channel_link')
    plan.changes.push({ index, name: rawName, psk, role: index === 0 ? 'primary' : 'secondary' })
  }
  if (replace)
    for (const c of current) {
      if (plan.rows.some((row) => row.index === c.index && row.same)) continue
      plan.removed.push(c.name)
      if (c.index >= share.channels.length)
        plan.changes.push({ index: c.index, name: '', psk: new Uint8Array(), role: 'disabled' })
    }
  // Write primary last so old secondaries never inherit its replacement key.
  plan.changes.sort((a, b) => b.index - a.index)
  return plan
}
