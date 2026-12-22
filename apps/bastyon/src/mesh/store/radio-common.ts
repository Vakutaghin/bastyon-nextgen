/**
 * Общее у сторов подключённых радио (MeshCore, Meshtastic): переподключение,
 * коды ошибок для интерфейса, последнее устройство аккаунта.
 */

import { MESH_LAST_DEVICE_PREFIX } from '@/blockchain/constants/storage'
import type { MeshNetwork } from '../ids'
import type { MeshTarget } from '../radio/open-link'
import { radioErrorFrom } from '../radio/types'

export type MeshConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting'

/** Паузы между попытками переподключения после обрыва, мс. */
export const RECONNECT_DELAYS = [2_000, 5_000, 15_000, 30_000]

/** Код ошибки для интерфейса (`mesh.errors.<код>`). */
export function meshErrorCode(e: unknown): string {
  if (e && typeof e === 'object' && 'code' in e) {
    const code = (e as { code: unknown }).code
    const message = e instanceof Error ? e.message : ''
    // Отказ с названной причиной (channels_full, channel_not_found) — по причине.
    if (code === 'rejected' && /^[a-z_]+$/.test(message) && message !== 'rejected') return message
    // Радио молчит — чаще всего на нём другая прошивка.
    if (code === 'timeout') return 'no_answer'
    if (typeof code === 'string') return code
  }
  return radioErrorFrom(e).code
}

// ─── Последнее радио аккаунта ─────────────────────────────────────────────
// Один ключ на аккаунт (его чистят при выходе и удалении аккаунта):
// `{ meshcore?: MeshTarget, meshtastic?: MeshTarget }`. Раньше там лежало
// одно радио MeshCore — такую запись читаем как радио MeshCore.

type LastDevices = Partial<Record<MeshNetwork, MeshTarget & { autoKey?: string }>>

function keyOf(address: string): string {
  return `${MESH_LAST_DEVICE_PREFIX}${address}`
}

function isTarget(t: unknown): t is MeshTarget {
  if (!t || typeof t !== 'object') return false
  const v = t as MeshTarget
  const valid = (s: unknown) => typeof s === 'string' && !!s.trim()
  if (v.transport === 'serial') return valid(v.path)
  if (v.transport === 'ble') return valid(v.id)
  return (
    v.transport === 'tcp' &&
    valid(v.host) &&
    Number.isInteger(v.port) &&
    v.port > 0 &&
    v.port <= 65535
  )
}

export function sameTarget(a: MeshTarget, b: MeshTarget): boolean {
  if (a.transport === 'serial') return b.transport === 'serial' && a.path === b.path
  if (a.transport === 'ble') return b.transport === 'ble' && a.id === b.id
  return b.transport === 'tcp' && a.host === b.host && a.port === b.port
}

function readAll(address: string): LastDevices {
  try {
    const raw = localStorage.getItem(keyOf(address))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (isTarget(parsed)) return { meshcore: parsed }
    if (!parsed || typeof parsed !== 'object') return {}
    const out: LastDevices = {}
    for (const [network, target] of Object.entries(parsed as Record<string, unknown>)) {
      if ((network === 'meshcore' || network === 'meshtastic') && isTarget(target)) {
        out[network] = target
      }
    }
    return out
  } catch {
    return {} // повреждённая запись — как будто её нет
  }
}

export function loadLastDevice(address: string | null, network: MeshNetwork) {
  if (!address) return null
  const saved = readAll(address)[network]
  if (!saved) return null
  const { autoKey, ...target } = saved
  return { target, autoKey: typeof autoKey === 'string' && autoKey ? autoKey : null }
}

export function saveLastDevice(
  address: string | null,
  network: MeshNetwork,
  target: MeshTarget,
  autoKey: string | null
): void {
  if (!address) return
  try {
    const all = readAll(address)
    all[network] = autoKey ? { ...target, autoKey } : target
    localStorage.setItem(keyOf(address), JSON.stringify(all))
  } catch {
    /* нет localStorage — просто не запомним */
  }
}
