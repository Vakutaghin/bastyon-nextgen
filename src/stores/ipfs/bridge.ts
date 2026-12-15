export type IpfsStatus = 'off' | 'installing' | 'starting' | 'running' | 'failed'

/** Снапшот из бэкенда (ipfs_status / ipfs_ensure / событие ipfs:state). */
export type IpfsStateSnapshot = {
  status: IpfsStatus
  message?: string | null
  gateway_port: number
  installed: boolean
}

export type IpfsInstallProgress = {
  phase: 'starting' | 'downloading' | 'verifying' | 'extracting' | 'ready'
  fraction: number
  message: string
}

/** Откуда тянуть контент: локальная нода или публичный шлюз (URL собирает Rust). */
export type IpfsGatewaySource = 'local' | 'public'

/** Публикация из «Моих файлов» (реестр аккаунта ведёт Rust, src-tauri/src/ipfs/shares.rs). */
export type IpfsShare = {
  /** Корень ссылки: каталог-обёртка у публичного файла, шифртекст у приватного. */
  cid: string
  name: string
  size: number
  addedAt: number
  /** Ключ приватного файла; у публичного нет. */
  key?: string
  /** Чужой файл, который аккаунт раздаёт дальше. */
  received?: boolean
}

/** Копия на удалённом pinning-сервисе. */
export type RemotePinStatus = 'queued' | 'pinning' | 'pinned' | 'failed'

/** Файл, выбранный в нативном диалоге: путь остаётся в Rust, у фронта — токен. */
export type IpfsPickedFile = { token: string; name: string; size: number }

/** Сколько скачано при сохранении на диск; total — размер из ссылки, если он там был. */
export type IpfsSaveProgress = { received: number; total: number | null; cancel: () => void }

/** Что окно просмотра показывает, пока нода ищет содержимое (`ipfs_viewer_status`). */
export interface IpfsViewerStatus {
  kind: 'loading' | 'error'
  heading: string
  detail: string
}

export type IpfsModalPhase = 'consent' | 'progress' | 'desktop-only' | 'tor-blocked' | 'pin-config'

export async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(cmd, args)
}

export async function tauriListen<T>(event: string, cb: (payload: T) => void): Promise<() => void> {
  const { listen } = await import('@tauri-apps/api/event')
  return listen<T>(event, (e) => cb(e.payload))
}
