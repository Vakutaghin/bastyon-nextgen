import type { MeshAttachment } from '@/db/types'
import { channelDialogId, directDialogId, roomDialogId, type MeshNetwork } from '../ids'
/** Вложения в строке списка диалогов и в уведомлении: значки и имена файлов. */
export function attachmentsLabel(list: MeshAttachment[] | undefined): string {
  return (list ?? [])
    .map((a) => (a.kind === 'image' ? '🖼' : a.kind === 'audio' ? '🎤' : `📎 ${a.name}`))
    .join(' ')
}

export type ChannelKind = 'public' | 'hashtag' | 'private'

export function newId(dialogId: string): string {
  const c = globalThis.crypto
  const uid =
    typeof c?.randomUUID === 'function' ? c.randomUUID() : `${Date.now()}-${Math.random()}`
  return `${dialogId}|${uid}`
}

export function shortKey(key: string): string {
  return key.slice(0, 8)
}

export function selfKeyOf(network: MeshNetwork, selfKey: string): string {
  return (network === 'lxmf' ? selfKey.slice(0, 32) : selfKey.slice(0, 12)).toLowerCase()
}

export function directFields(network: MeshNetwork, selfKey: string, peer: string, name: string) {
  return {
    id: directDialogId(network, selfKey, peer),
    ...(network === 'lxmf' ? { lxmfChecked: true } : { pkiChecked: true }),
    network,
    selfKey: selfKeyOf(network, selfKey),
    kind: 'direct' as const,
    peerKey: null as string | null,
    name,
  }
}

export function roomFields(network: MeshNetwork, selfKey: string, room: string, name: string) {
  return {
    id: roomDialogId(network, selfKey, room),
    network,
    selfKey: selfKey.slice(0, 12).toLowerCase(),
    kind: 'room' as const,
    peerKey: null as string | null,
    name,
  }
}

export function channelFields(
  network: MeshNetwork,
  selfKey: string,
  channel: { id: string; name: string; kind: ChannelKind }
) {
  return {
    id: channelDialogId(network, selfKey, channel.id),
    network,
    selfKey: network === 'rrc' ? selfKey : selfKey.slice(0, 12).toLowerCase(),
    kind: 'channel' as const,
    peerKey: null,
    channelKind: channel.kind,
    name: channel.name,
  }
}
