import {
  DEFAULT_BRIDGE_KIND,
  TOR_BRIDGE_KINDS,
  type TorBridgeKind,
  type TorBridgesResult,
} from './tor-types'
import { torInvoke, routeDeadline } from './tor-bridge'

const LS_BRIDGES_KIND = 'tor:bridges:kind'
const LS_BRIDGES_CUSTOM = 'tor:bridges:custom'

function loadString(key: string, def: string): string {
  try {
    return localStorage.getItem(key) ?? def
  } catch {
    return def
  }
}

/** Сохранённый выбор; незнакомое значение — автоподбор. */
export function loadBridgeKind(): TorBridgeKind {
  const raw = loadString(LS_BRIDGES_KIND, DEFAULT_BRIDGE_KIND)
  return (TOR_BRIDGE_KINDS as readonly string[]).includes(raw)
    ? (raw as TorBridgeKind)
    : DEFAULT_BRIDGE_KIND
}

export function savedBridges() {
  return loadString(LS_BRIDGES_CUSTOM, '')
}

export interface BridgeConfig {
  useBridges: boolean
  kind: TorBridgeKind
  customBridges?: string
}

export function saveBridges(kind: TorBridgeKind, custom: string) {
  const old = savedBridges()
  const oldKind = loadBridgeKind()
  try {
    if (custom !== old) localStorage.setItem(LS_BRIDGES_CUSTOM, custom)
    localStorage.setItem(LS_BRIDGES_KIND, kind)
    if (savedBridges() !== custom || loadBridgeKind() !== kind) throw new Error('tor_storage')
  } catch {
    try {
      if (old !== custom) localStorage.setItem(LS_BRIDGES_CUSTOM, old)
      if (kind !== oldKind) localStorage.setItem(LS_BRIDGES_KIND, oldKind)
    } catch {
      /* Still report the storage failure. */
    }
    throw new Error('tor_storage')
  }
}

export async function sendBridges(kind: TorBridgeKind, custom: string) {
  const result = await routeDeadline(
    torInvoke<TorBridgesResult>('tor_set_bridges', {
      payload: {
        use_bridges: kind !== 'none',
        kind,
        custom_bridges:
          kind === 'custom'
            ? custom
                .split('\n')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
      },
    })
  )
  if (kind === 'custom' && !result?.accepted?.length) throw new Error('tor_no_bridges')
  if (result?.snapshot?.bridge_kind !== kind || result.snapshot.use_bridges !== (kind !== 'none')) {
    throw new Error('tor_bridges')
  }
  return result
}
