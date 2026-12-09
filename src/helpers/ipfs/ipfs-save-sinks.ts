// Куда сохранить скачанный и проверенный IPFS-файл, когда своей ноды нет:
//  - компьютер без модуля (Tauri): системный диалог «Сохранить», куски пишет
//    Rust (src-tauri/src/ipfs/sink.rs) — у WKWebView и WebKitGTK своего диалога нет;
//  - Android: свой плагин DeviceSave (helpers/common/device-save) — сразу в
//    «Загрузки» (Android 10+) или окно «Сохранить как» (7–9), куски через мост;
//  - iOS (Capacitor): по кускам во временную папку приложения, потом
//    системное «Поделиться» — оттуда «Сохранить в Файлы» или любое приложение;
//  - браузер с File System Access (Chrome, Edge): диалог сохранения и запись
//    на диск по мере скачивания, без потолка памяти;
//  - остальные браузеры: файл собирается в Blob и уходит обычной загрузкой,
//    поэтому у этого способа потолок размера.
import { isMobile, isTauri } from '@mobile/utils/platform'
import { triggerAnchorDownload } from '@/helpers/common/anchor-download'
import { announceSaved, DeviceSave, deviceSaved, hasDeviceSave } from '@/helpers/common/device-save'
import { isAbortError } from './ipfs-errors'

export type SinkKind = 'share' | 'device' | 'disk' | 'blob'

export interface SaveSink {
  readonly kind: SinkKind
  /** Сколько байт этот способ выдержит. */
  readonly maxBytes: number
  /**
   * Сам скажет человеку, чем кончилось («Поделиться» или тост «Сохранено…»):
   * вызывающему свой тост об успехе не нужен.
   */
  readonly announces: boolean
  write(chunk: Uint8Array): Promise<void>
  /** Файл готов: сохранить (на iOS — отдать в «Поделиться»). */
  close(): Promise<void>
  /** Отмена или ошибка: недокачанный файл не остаётся. */
  abort(): Promise<void>
}

/** Как MAX_VERIFIED_DOWNLOAD_BYTES в Rust. */
export const MAX_FILE_BYTES = 4 * 1024 ** 3
/** Blob держит файл в памяти вкладки. */
export const MAX_BLOB_BYTES = 1024 ** 3
/** Раз в столько байт куски сливаются в Blob — браузер может убрать их из памяти JS. */
const BLOB_BATCH_BYTES = 16 * 1024 * 1024
/** Кусок записи на телефоне: каждый идёт через мост Capacitor в base64. */
const SHARE_FLUSH_BYTES = 2 * 1024 * 1024
/** Кусок записи на компьютере: каждый — отдельный вызов Rust. */
const DESKTOP_FLUSH_BYTES = 1024 * 1024
/** Папка загрузок в кэше приложения; чистится перед каждой новой. */
const SHARE_DIR = 'ipfs-downloads'

type SaveFilePicker = (options: { suggestedName?: string }) => Promise<FileSystemFileHandle>

/**
 * Способ сохранения для этого устройства. На десктопном браузере сначала
 * открывается диалог сохранения, поэтому вызывать — прямо по клику
 * пользователя. null — диалог закрыли.
 */
export async function openSaveSink(name: string): Promise<SaveSink | null> {
  if (isTauri()) return openDesktopSink(name)
  if (hasDeviceSave()) return openDeviceSink(name)
  if (isMobile()) return openShareSink(name)
  const picker = (window as Window & { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  if (picker) {
    try {
      const handle = await picker.call(window, { suggestedName: name })
      return new DiskSink(await handle.createWritable())
    } catch (e) {
      if (isAbortError(e)) return null
      // Нет жеста пользователя или запрет политики — обычная загрузка.
    }
  }
  return new BlobSink(name)
}

class DiskSink implements SaveSink {
  readonly kind = 'disk'
  readonly maxBytes = MAX_FILE_BYTES
  readonly announces = false

  constructor(private readonly writable: FileSystemWritableFileStream) {}

  write(chunk: Uint8Array): Promise<void> {
    return this.writable.write(chunk as Uint8Array<ArrayBuffer>)
  }

  close(): Promise<void> {
    return this.writable.close()
  }

  async abort(): Promise<void> {
    // Браузер пишет во временный файл и заменяет им выбранный только в close().
    await this.writable.abort().catch(() => {})
  }
}

export class BlobSink implements SaveSink {
  readonly kind = 'blob'
  readonly maxBytes = MAX_BLOB_BYTES
  readonly announces = false
  private parts: Blob[] = []
  private batch: Uint8Array<ArrayBuffer>[] = []
  private batchBytes = 0

  constructor(private readonly name: string) {}

  async write(chunk: Uint8Array): Promise<void> {
    this.batch.push(chunk as Uint8Array<ArrayBuffer>)
    this.batchBytes += chunk.length
    if (this.batchBytes >= BLOB_BATCH_BYTES) this.seal()
  }

  private seal(): void {
    if (this.batch.length) this.parts.push(new Blob(this.batch))
    this.batch = []
    this.batchBytes = 0
  }

  async close(): Promise<void> {
    this.seal()
    const url = URL.createObjectURL(new Blob(this.parts, { type: 'application/octet-stream' }))
    this.parts = []
    triggerAnchorDownload(url, this.name)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  async abort(): Promise<void> {
    this.parts = []
    this.batch = []
    this.batchBytes = 0
  }
}

type Invoke = typeof import('@tauri-apps/api/core').invoke

async function openDesktopSink(name: string): Promise<SaveSink | null> {
  const { invoke } = await import('@tauri-apps/api/core')
  const token = await invoke<string | null>('ipfs_sink_open', { suggestedName: name })
  return token ? new DesktopSink(invoke, token) : null
}

export class DesktopSink implements SaveSink {
  readonly kind = 'disk'
  readonly maxBytes = MAX_FILE_BYTES
  readonly announces = false
  private batch: Uint8Array<ArrayBuffer>[] = []
  private batchBytes = 0

  constructor(
    private readonly invoke: Invoke,
    private readonly token: string
  ) {}

  async write(chunk: Uint8Array): Promise<void> {
    this.batch.push(chunk as Uint8Array<ArrayBuffer>)
    this.batchBytes += chunk.length
    if (this.batchBytes >= DESKTOP_FLUSH_BYTES) await this.flush()
  }

  private async flush(): Promise<void> {
    if (!this.batchBytes) return
    const body = new Uint8Array(this.batchBytes)
    let offset = 0
    for (const part of this.batch) {
      body.set(part, offset)
      offset += part.length
    }
    this.batch = []
    this.batchBytes = 0
    // Сырое тело IPC, а не JSON-массив чисел: см. save_temp_file в lib.rs.
    await this.invoke('ipfs_sink_write', body, { headers: { 'x-sink': this.token } })
  }

  async close(): Promise<void> {
    await this.flush()
    await this.invoke('ipfs_sink_close', { token: this.token })
  }

  async abort(): Promise<void> {
    this.batch = []
    this.batchBytes = 0
    await this.invoke('ipfs_sink_abort', { token: this.token }).catch(() => {})
  }
}

type FilesystemApi = typeof import('@capacitor/filesystem').Filesystem
type ShareApi = typeof import('@capacitor/share').Share
type Directory = import('@capacitor/filesystem').Directory

async function openShareSink(name: string): Promise<SaveSink> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ])
  // Прошлые загрузки уже отданы в «Поделиться» — не даём кэшу расти.
  await Filesystem.rmdir({ path: SHARE_DIR, directory: Directory.Cache, recursive: true }).catch(
    () => {}
  )
  return new ShareSink(
    Filesystem,
    Share,
    Directory.Cache,
    `${SHARE_DIR}/${Date.now()}/${name}`,
    name
  )
}

/** base64 без префикса data-URL: так файл пишет Filesystem. */
function toBase64(parts: Uint8Array<ArrayBuffer>[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const url = String(reader.result)
      resolve(url.slice(url.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob(parts))
  })
}

/** Stage chat attachments in the app cache so the OS can grant the recipient read access. */
export async function shareDeviceFiles(files: File[], text: string): Promise<void> {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import('@capacitor/filesystem'),
    import('@capacitor/share'),
  ])
  const directory = Directory.Cache
  const root = 'chat-share'
  const previous = await Filesystem.readdir({ directory, path: root }).catch(() => ({ files: [] }))
  for (const item of previous.files) {
    if (item.mtime && Date.now() - item.mtime > 86400000)
      await Filesystem.rmdir({ directory, path: root + '/' + item.name, recursive: true }).catch(
        () => {}
      )
  }
  const batch = root + '/' + crypto.randomUUID()
  const uris: string[] = []
  try {
    for (const [i, file] of files.entries()) {
      const path = batch + '/' + i + '/' + file.name
      for (let pos = 0; pos < file.size || pos === 0; pos += SHARE_FLUSH_BYTES) {
        const data = await toBase64([
          new Uint8Array(await file.slice(pos, pos + SHARE_FLUSH_BYTES).arrayBuffer()),
        ])
        if (pos) await Filesystem.appendFile({ directory, path, data })
        else await Filesystem.writeFile({ directory, path, data, recursive: true })
      }
      uris.push((await Filesystem.getUri({ directory, path })).uri)
    }
    await Share.share({ files: uris, text: text || undefined })
  } catch (error) {
    await Filesystem.rmdir({ directory, path: batch, recursive: true }).catch(() => {})
    throw error
  }
}

export class ShareSink implements SaveSink {
  readonly kind = 'share'
  readonly maxBytes = MAX_FILE_BYTES
  readonly announces = true
  private batch: Uint8Array<ArrayBuffer>[] = []
  private batchBytes = 0
  private created = false

  constructor(
    private readonly fs: FilesystemApi,
    private readonly share: ShareApi,
    private readonly directory: Directory,
    private readonly path: string,
    private readonly name: string
  ) {}

  async write(chunk: Uint8Array): Promise<void> {
    this.batch.push(chunk as Uint8Array<ArrayBuffer>)
    this.batchBytes += chunk.length
    if (this.batchBytes >= SHARE_FLUSH_BYTES) await this.flush()
  }

  private async flush(): Promise<void> {
    const data = await toBase64(this.batch)
    this.batch = []
    this.batchBytes = 0
    const target = { path: this.path, directory: this.directory, data }
    if (this.created) {
      await this.fs.appendFile(target)
    } else {
      await this.fs.writeFile({ ...target, recursive: true })
      this.created = true
    }
  }

  async close(): Promise<void> {
    await this.flush()
    const { uri } = await this.fs.getUri({ path: this.path, directory: this.directory })
    try {
      await this.share.share({ title: this.name, files: [uri] })
    } catch {
      // «Поделиться» закрыли — файл скачан, повторить можно новым кликом.
    }
  }

  async abort(): Promise<void> {
    this.batch = []
    this.batchBytes = 0
    await this.fs.deleteFile({ path: this.path, directory: this.directory }).catch(() => {})
  }
}

/** Android: окно «Сохранить как» (7–9) закрыли — null. */
async function openDeviceSink(name: string): Promise<SaveSink | null> {
  const { token, cancelled } = await DeviceSave.begin({ name })
  if (cancelled || !token) return null
  return new DeviceSink(DeviceSave, token, name)
}

/**
 * Android: куски по 2 МБ через мост Capacitor (base64) прямо в файл в
 * «Загрузках» — без копии во временной папке, как было у «Поделиться».
 */
export class DeviceSink implements SaveSink {
  readonly kind = 'device'
  readonly maxBytes = MAX_FILE_BYTES
  readonly announces = true
  private batch: Uint8Array<ArrayBuffer>[] = []
  private batchBytes = 0

  constructor(
    private readonly plugin: typeof DeviceSave,
    private readonly token: string,
    private readonly name: string
  ) {}

  async write(chunk: Uint8Array): Promise<void> {
    this.batch.push(chunk as Uint8Array<ArrayBuffer>)
    this.batchBytes += chunk.length
    if (this.batchBytes >= SHARE_FLUSH_BYTES) await this.flush()
  }

  private async flush(): Promise<void> {
    if (!this.batchBytes) return
    const data = await toBase64(this.batch)
    this.batch = []
    this.batchBytes = 0
    await this.plugin.append({ token: this.token, data })
  }

  async close(): Promise<void> {
    await this.flush()
    announceSaved(deviceSaved(await this.plugin.finish({ token: this.token }), this.name))
  }

  async abort(): Promise<void> {
    this.batch = []
    this.batchBytes = 0
    await this.plugin.abort({ token: this.token }).catch(() => {})
  }
}
