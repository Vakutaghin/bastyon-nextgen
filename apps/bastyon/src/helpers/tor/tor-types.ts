export type TorStatus = 'off' | 'installing' | 'starting' | 'bootstrapping' | 'ready' | 'failed'

/**
 * `auto` — мосты по стране через Moat, как Connection Assist в Tor Browser
 * (src-tauri/crates/bastyon-tor/src/connect.rs). `meek` — встроенный meek_lite через CDN.
 */
export type TorBridgeKind = 'none' | 'auto' | 'snowflake' | 'obfs4' | 'meek' | 'custom'

export const TOR_BRIDGE_KINDS: readonly TorBridgeKind[] = [
  'auto',
  'none',
  'snowflake',
  'obfs4',
  'meek',
  'custom',
]

/** Тот, кто мосты не выбирал, получает автоподбор: из РФ без мостов Tor не подключается. */
export const DEFAULT_BRIDGE_KIND: TorBridgeKind = 'auto'

/** Ошибки со своим текстом в меню (src-tauri/crates/bastyon-tor/src/state.rs, TorErrorCode). */
export type TorErrorCode =
  | 'all_methods_failed'
  | 'no_valid_bridges'
  | 'process_exited'
  | 'local_transport'

export type TorStateSnapshot = {
  status: TorStatus
  generation?: number
  revision?: number
  webview_ready?: boolean
  bootstrap_pct: number
  message?: string | null
  socks_port: number
  control_port: number
  use_bridges: boolean
  bridge_kind: TorBridgeKind
  /** Чем подключается текущая попытка: `direct`, `snowflake`, `webtunnel`… */
  active_transport?: string | null
  /** Номер попытки автоподбора, с 1. */
  attempt?: number
  /** Страна по данным Moat (`ru`). */
  country?: string | null
  /** Бутстрап давно не двигается — способ, похоже, заблокирован. */
  stalled?: boolean
  /** Идёт запрос мостов у Moat. */
  fetching_bridges?: boolean
  error_code?: TorErrorCode | null
}

export type TorBridgesResult = {
  snapshot: TorStateSnapshot
  rejected: string[]
  accepted: string[]
}

export type TorRequestedBridges = { country: string | null; bridges: string[] }

export type TorInstallProgress = {
  generation?: number
  phase: 'starting' | 'downloading' | 'verifying' | 'extracting' | 'ready'
  fraction: number
  message: string
}
