/**
 * Обновление изнутри приложения на компьютере (Tauri updater).
 *
 * Плагин берёт latest.json последнего релиза, проверяет подпись minisign
 * открытым ключом из tauri.conf.json (plugins.updater), скачивает сборку для
 * этой системы и ставит её поверх. Скачанное приложением macOS карантином не
 * помечает, поэтому «Всё равно открыть» не спрашивается, а постоянная подпись
 * сборок (scripts/macos-signing-key.sh) снимает вопрос связки ключей и
 * повторные запросы микрофона.
 *
 * На Windows обновление ставит установщик NSIS для текущего пользователя:
 * без прав администратора и вопроса UAC. Плагин запускает его и сразу
 * завершает приложение, поэтому дочерние процессы (Kubo, mesh, Tor) гасим
 * заранее — `prepare_update_exit`. Стоявшую из MSI версию установщик сам
 * удаляет (один вопрос UAC) и ставит новую в папку пользователя, см.
 * src-tauri/windows/installer.nsi.
 *
 * При включённом Tor проверка и загрузка идут через его SOCKS, как и
 * остальные запросы (V20, fail-closed): пока Tor не готов — ждём, упал —
 * ошибка, а не прямое соединение.
 */

import { torRoute } from '@/helpers/tor/tor-gate'
import { checkRoute, routeSignal } from '@/helpers/tor/route-lifetime'

export interface InstallProgress {
  phase: 'download' | 'install'
  /** Скачанная доля 0…1; `null` — сервер не назвал размер. */
  fraction: number | null
}

/**
 * `restarting` — новая версия стоит, приложение перезапускается;
 * `unavailable` — в релизе нет обновления для этой системы (или оно не новее).
 */
export type InstallResult = 'restarting' | 'unavailable'

type UpdateEvent = { install: true } | { received: number; total: number | null }

export async function installUpdate(
  onProgress: (progress: InstallProgress) => void
): Promise<InstallResult> {
  const signal = routeSignal()
  const mode = await torRoute('update', signal)
  const { useTorStore } = await import('@/stores/tor-store')
  const { invoke, Channel } = await import('@tauri-apps/api/core')
  checkRoute(signal)
  const store = useTorStore()
  const progress = new Channel<UpdateEvent>()
  progress.onmessage = (event) => {
    if (signal.aborted) return
    if ('install' in event) onProgress({ phase: 'install', fraction: 1 })
    else
      onProgress({
        phase: 'download',
        fraction: event.total ? Math.min(1, event.received / event.total) : null,
      })
  }
  onProgress({ phase: 'download', fraction: null })
  checkRoute(signal)
  const installed = await invoke<boolean>('install_signed_update', {
    generation: store.session.generation ?? 0,
    socksPort: mode === 'tor' ? store.socksPort : null,
    progress,
  })
  if (!installed) return 'unavailable'
  const { relaunch } = await import('@tauri-apps/plugin-process')
  await relaunch()
  return 'restarting'
}
