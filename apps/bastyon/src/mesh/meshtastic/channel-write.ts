import { create } from '@bufbuild/protobuf'
import { Channel } from '@meshtastic/protobufs'
import type { AdminQueue } from './admin-queue'
import { MeshtasticError } from './client'
import { channelFromRaw, ChannelRole, rawChannelSettings, type MtChannel } from './codec'

export function withPrecision(c: MtChannel, precision: number): MtChannel {
  const moduleSettings = create(Channel.ModuleSettingsSchema, {
    ...(c.settings?.moduleSettings ?? create(Channel.ModuleSettingsSchema)),
    positionPrecision: precision,
  })
  return channelFromRaw(
    create(Channel.ChannelSchema, {
      index: c.index,
      role: c.role === 'primary' ? ChannelRole.PRIMARY : ChannelRole.SECONDARY,
      settings: { ...c.settings!, moduleSettings },
    })
  )
}
export function makeChannel(
  index: number,
  role: MtChannel['role'],
  name: string,
  psk: Uint8Array
): MtChannel {
  return {
    index,
    role,
    name,
    psk,
    settings: rawChannelSettings(name, psk),
    uplinkEnabled: false,
    downlinkEnabled: false,
    positionPrecision: 0,
    muted: false,
  }
}

/** Firmware persists each slot separately. Restore in reverse, including a possible lost ACK. */
export async function writeBatch(
  changes: MtChannel[],
  slots: MtChannel[],
  admin: AdminQueue,
  rebuild: () => Promise<void>,
  disconnect: () => Promise<void>
) {
  const attempted: MtChannel[] = []
  const send = async (c: MtChannel) => {
    await admin.send({
      payloadVariant: {
        case: 'setChannel',
        value: {
          index: c.index,
          role: c.role === 'primary' ? 1 : c.role === 'secondary' ? 2 : 0,
          settings: c.settings ?? rawChannelSettings(c.name, c.psk),
        },
      },
    })
    slots[c.index] = c
    await rebuild()
  }
  try {
    for (const c of changes) {
      if (!slots[c.index]) throw new MeshtasticError('rejected', 'channel_not_found')
      attempted.push(slots[c.index]!)
      await send(c)
    }
  } catch (e) {
    try {
      for (const c of attempted.reverse()) await send(c)
    } catch {
      await disconnect()
      throw new MeshtasticError('rejected', 'channel_partial')
    }
    throw e
  }
}
