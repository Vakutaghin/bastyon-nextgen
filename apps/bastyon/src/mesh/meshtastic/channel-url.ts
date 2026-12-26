import { create, fromBinary, toBinary } from '@bufbuild/protobuf'
import { AppOnly } from '@meshtastic/protobufs'
import type { MtLoRa, RawLoRaConfig } from './codec'
import { validChannel } from './channels'

export function loraFromRaw(l: RawLoRaConfig): MtLoRa {
  return {
    region: l.region,
    usePreset: l.usePreset,
    modemPreset: l.modemPreset,
    hopLimit: l.hopLimit,
    txEnabled: l.txEnabled,
    txPower: l.txPower,
  }
}

// ─── Каналы в ссылке ──────────────────────────────────────────────────────

export interface ChannelSetShare {
  channels: Array<{ name: string; psk: Uint8Array }>
  /** Регион и пресет из ссылки, если они там есть. */
  lora: MtLoRa | null
}

function base64UrlEncode(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlDecode(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/')
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4))
  const bin = atob(b64 + pad)
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

/** Ссылка на каналы `https://meshtastic.org/e/#…` — как в официальных приложениях. */
export function encodeChannelUrl(
  channels: Array<{ name: string; psk: Uint8Array }>,
  lora: RawLoRaConfig | null,
  add = false
): string {
  // Ссылка «добавить» не несёт настроек радио — так же делает приложение для Android.
  const set = create(AppOnly.ChannelSetSchema, {
    settings: channels.map((c) => ({ name: c.name, psk: c.psk })),
    loraConfig: add ? undefined : (lora ?? undefined),
  })
  const hash = base64UrlEncode(toBinary(AppOnly.ChannelSetSchema, set))
  return `https://meshtastic.org/e/${add ? '?add=true' : ''}#${hash}`
}

/** Каналы из ссылки или `null`, если это не ссылка Meshtastic на каналы. */
export function decodeChannelUrl(url: string): ChannelSetShare | null {
  const trimmed = url.trim()
  const hashAt = trimmed.indexOf('#')
  if (
    trimmed.length > 4096 ||
    !/^https:\/\/meshtastic\.org\/e\/(?:\?add=true)?#[A-Za-z0-9_-]+={0,2}$/i.test(trimmed)
  )
    return null
  try {
    const set = fromBinary(AppOnly.ChannelSetSchema, base64UrlDecode(trimmed.slice(hashAt + 1)))
    if (!set.settings.length || set.settings.some((s) => !validChannel(s.name, s.psk))) return null
    return {
      channels: set.settings.map((s) => ({ name: s.name, psk: s.psk })),
      lora: set.loraConfig ? loraFromRaw(set.loraConfig) : null,
    }
  } catch {
    return null
  }
}
