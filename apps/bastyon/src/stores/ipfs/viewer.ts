import { t } from '@/i18n'
import type { IpfsTarget } from '@/helpers/ipfs/ipfs-link'
import {
  tauriInvoke,
  type IpfsGatewaySource,
  type IpfsSaveProgress,
  type IpfsViewerStatus,
} from './bridge'

type SaveOptions = {
  /** Размер из ссылки — итог для прогресса. */
  sizeHint?: number | null
  /** Первый вызов — сразу после выбора места: можно показывать прогресс с отменой. */
  onProgress?: (progress: IpfsSaveProgress) => void
}

/** Слушатели прогресса сохранений по id; событие `ipfs:save-progress` от Rust. */
export const saveListeners = new Map<string, (received: number, total: number | null) => void>()

/** Rust отвечает этим на отменённое сохранение (ipfs_cancel_save). */
const SAVE_CANCELLED = 'cancelled'

/** Подписи окна просмотра: кнопка «Скачать» поверх файла и ошибка сохранения. */
function viewerText(): { save: string; saveFailed: string } {
  return { save: t('header.ipfsViewerSave'), saveFailed: t('header.ipfsViewerSaveFailed') }
}

interface ViewerContext {
  message: string | null
  subscribe(): Promise<void>
  _save(
    options: SaveOptions,
    run: (id: string, sizeHint: number | null) => Promise<boolean>
  ): Promise<'saved' | 'cancelled' | 'failed'>
}

export const viewerActions = {
  /**
   * Тянет шифртекст (источник — не URL, а 'local' | 'public': URL собирает Rust
   * по белому списку), расшифровывает и пишет туда, куда пользователь укажет в
   * нативном save-диалоге (Rust). 'saved' | 'cancelled' | 'failed'.
   */
  async saveEncrypted(
    this: ViewerContext,
    source: IpfsGatewaySource,
    cid: string,
    key: string,
    suggestedName: string,
    options: SaveOptions = {}
  ): Promise<'saved' | 'cancelled' | 'failed'> {
    return this._save(options, (id, sizeHint) =>
      tauriInvoke<boolean>('ipfs_save_encrypted', {
        source,
        cid,
        key,
        suggestedName,
        id,
        sizeHint,
      })
    )
  },

  /**
   * Сохранить файл по ссылке. Диалог и сборка URL — в Rust (путь из webview
   * не принимается); с публичного шлюза файл проверяется по CID, с локальной
   * ноды — идёт потоком (её блоки проверяет сама нода). В message — код
   * ошибки Rust (`verify-mismatch`, `verify-unsupported`, …).
   */
  async saveFile(
    this: ViewerContext,
    source: IpfsGatewaySource,
    target: IpfsTarget,
    suggestedName: string,
    options: SaveOptions = {}
  ): Promise<'saved' | 'cancelled' | 'failed'> {
    return this._save(options, (id, sizeHint) =>
      tauriInvoke<boolean>('ipfs_save', {
        source,
        namespace: target.namespace,
        root: target.root,
        path: target.path,
        suggestedName,
        id,
        sizeHint,
      })
    )
  },

  /** Общее у сохранений: id для прогресса и отмены, разбор результата. */
  async _save(
    this: ViewerContext,
    options: SaveOptions,
    run: (id: string, sizeHint: number | null) => Promise<boolean>
  ): Promise<'saved' | 'cancelled' | 'failed'> {
    const id = crypto.randomUUID()
    const cancel = (): void => void tauriInvoke('ipfs_cancel_save', { id }).catch(() => {})
    const { onProgress } = options
    if (onProgress) {
      saveListeners.set(id, (received, total) => onProgress({ received, total, cancel }))
    }
    try {
      await this.subscribe().catch(() => {})
      return (await run(id, options.sizeHint ?? null)) ? 'saved' : 'cancelled'
    } catch (e) {
      if (String(e) === SAVE_CANCELLED) return 'cancelled'
      this.message = String(e)
      return 'failed'
    } finally {
      saveListeners.delete(id)
    }
  },

  /**
   * Окно-просмотрщик создаёт Rust (incognito + on_navigation по белому списку);
   * повторный вызов с той же меткой — фокус существующего. `waited` — окно
   * уже показывало ожидание: если его закрыли, новое не открывается.
   */
  async openViewer(label: string, url: string, title: string, waited = false): Promise<void> {
    await tauriInvoke('ipfs_open_viewer', { label, url, title, waited, text: viewerText() })
  },

  /**
   * Страница ожидания или ошибки в окне просмотра; `start` — создать окно.
   * false — показывать некуда: окно с содержимым уже открыто или окно
   * ожидания закрыли.
   */
  async viewerStatus(
    label: string,
    title: string,
    status: IpfsViewerStatus,
    start: boolean
  ): Promise<boolean> {
    try {
      return await tauriInvoke<boolean>('ipfs_viewer_status', {
        label,
        title,
        status,
        start,
        text: viewerText(),
      })
    } catch (e) {
      console.warn('[ipfs] viewer status failed', e)
      return false
    }
  },

  /** Закрыть окно ожидания: ссылка оказалась файлом для скачивания. */
  async closeViewer(label: string): Promise<void> {
    await tauriInvoke('ipfs_viewer_close', { label }).catch(() => {})
  },
}
