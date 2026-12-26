import { expect, type Page } from '@playwright/test'
import type { MockNodeData } from './mock-node'
import type { FakeCompanion } from '../../src/mesh/meshcore/testing/fake-companion'
import {
  APP_TO_RADIO,
  encodeStreamFrame,
  RADIO_TO_APP,
  StreamDeframer,
} from '../../src/mesh/meshcore/framing'
import {
  encodeStreamPacket,
  StreamDeframer as PacketDeframer,
} from '../../src/mesh/meshtastic/framing'
import type { FakeMeshtasticDevice } from '../../src/mesh/meshtastic/testing/fake-device'
export const MNEMONIC =
  'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'

const PORT = {
  path: '/dev/cu.usbserial-0001',
  kind: 'usb',
  vid: 0x10c4,
  pid: 0xea60,
  manufacturer: 'Silicon Labs',
  product: 'CP2102 USB to UART',
  serialNumber: '0001',
}

export const DATA: MockNodeData = { profiles: [], posts: [], comments: [] }

/** Поток байтов до поддельного радио: то, что видит порт USB. */
interface FakePort {
  /** Байты от приложения (кадры протокола). */
  write(bytes: Uint8Array): void
  /** Байты от радио — приложению. Возвращает отписку. */
  onBytes(cb: (bytes: Uint8Array) => void): () => void
  /** Радио пропало само (перезагрузка, кабель). */
  onClose(cb: (reason: string) => void): void
  close(): void
}

/** Порт радио MeshCore: кадры `<`/`>`. */
export function meshcorePort(radio: FakeCompanion): FakePort {
  const deframer = new StreamDeframer(APP_TO_RADIO)
  let stop: () => void = () => {}
  return {
    write(bytes) {
      for (const frame of deframer.push(bytes)) void radio.receiveCommand(frame)
    },
    onBytes(cb) {
      stop = radio.onFrameToApp((frame) => cb(encodeStreamFrame(frame, RADIO_TO_APP)))
      return stop
    },
    onClose() {},
    close: () => stop(),
  }
}

/** Порт радио Meshtastic: пакеты `0x94 0xC3`. */
export function meshtasticPort(radio: FakeMeshtasticDevice): FakePort {
  const link = radio.connect('usb')
  const deframer = new PacketDeframer()
  return {
    write(bytes) {
      for (const packet of deframer.push(bytes).packets) void link.send(packet)
    },
    onBytes(cb) {
      return link.onPacket((packet) => cb(encodeStreamPacket(packet)))
    },
    onClose(cb) {
      link.onClose((reason) => cb(reason ?? 'device_lost'))
    },
    close: () => void link.close(),
  }
}

/** Команды радио из страницы — к поддельному радио Алисы. */
export class RadioBridge {
  private next = 1
  private readonly links = new Map<number, FakePort>()

  constructor(
    private readonly page: Page,
    private readonly openPort: (path: string) => FakePort,
    private readonly paths = [PORT.path]
  ) {}

  private deliver(channel: number, index: number, message: unknown): void {
    void this.page
      .evaluate(([c, i, m]) => window.__meshDeliver?.(c as number, i as number, m), [
        channel,
        index,
        message,
      ] as const)
      .catch(() => {})
  }

  async invoke(
    cmd: string,
    args: Record<string, unknown>
  ): Promise<{ value?: unknown; error?: string }> {
    switch (cmd) {
      case 'radio_serial_ports':
        return { value: [PORT] }
      case 'radio_serial_open': {
        if (!this.paths.includes(String(args.path)))
          return { error: `port_not_found: ${String(args.path)}` }
        const id = this.next++
        const channel = (args.onEvent as { __channel: number }).__channel
        let index = 0
        const port = this.openPort(String(args.path))
        port.onBytes((bytes) =>
          this.deliver(channel, index++, { kind: 'data', bytes: Array.from(bytes) })
        )
        port.onClose((reason) => {
          this.links.delete(id)
          this.deliver(channel, index++, { kind: 'closed', reason })
        })
        this.links.set(id, port)
        return { value: id }
      }
      case 'radio_write': {
        const port = this.links.get(args.link as number)
        if (!port) return { error: 'link_not_found: closed' }
        port.write(Uint8Array.from(args.data as number[]))
        return { value: null }
      }
      case 'radio_close': {
        this.links.get(args.link as number)?.close()
        this.links.delete(args.link as number)
        return { value: null }
      }
      default:
        return { error: `not_mocked: ${cmd}` }
    }
  }
}

declare global {
  interface Window {
    __meshBridge?: (cmd: string, args: string) => Promise<{ value?: unknown; error?: string }>
    __meshDeliver?: (channel: number, index: number, message: unknown) => void
  }
}

/** Кто отвечает на команды Tauri: поддельное радио или узел Reticulum. */
interface Bridge {
  invoke(cmd: string, args: Record<string, unknown>): Promise<{ value?: unknown; error?: string }>
}

/**
 * Узел Reticulum вместо `rns_*` (модуль mesh-сетей, src-tauri/src/mesh): стек заменён, логика
 * страницы, сторов и мессенджера — настоящая. События — из теста.
 */
export class RnsBridge implements Bridge {
  syncs = 0
  syncError?: string
  legacySyncs = 0
  syncRequest = 0
  static readonly ADDRESS = 'a1'.repeat(16)
  private channel: number | null = null
  private index = 0
  private nextId = 1
  readonly sent: Array<{
    id: string
    to: string
    content: string
    attachments?: Array<{ kind: string; name: string; mime: string; data: string }>
    custom?: { kind: string; data: string } | null
  }> = []
  /** Страницы узла NomadNet: путь → micron; запросы — с данными форм. */
  readonly pages: Record<string, (data: Record<string, string>) => string> = {}
  readonly pageRequests: Array<{ node: string; path: string; data: Record<string, string> }> = []
  /** Открытые бумажные сообщения (ссылки lxm://). */
  readonly ingested: string[] = []
  /** Таблица путей узла (обзор сети). */
  paths: Array<Record<string, unknown>> = []
  /** Ключи собеседников из записей связки: адрес LXMF → ключ. */
  readonly learned: Record<string, string> = {}
  /** Запрошенные файлы NomadNet; путь из `refused` узел отдаёт страницей-отказом. */
  readonly downloads: Array<{ node: string; path: string }> = []
  readonly refused = new Set<string>()

  constructor(private readonly page: Page) {}

  emit(event: Record<string, unknown>): void {
    if (this.channel === null) return
    const [c, i] = [this.channel, this.index++]
    void this.page
      .evaluate(([ch, ix, m]) => window.__meshDeliver?.(ch as number, ix as number, m), [
        c,
        i,
        event,
      ] as const)
      .catch(() => {})
  }

  async invoke(
    cmd: string,
    args: Record<string, unknown>
  ): Promise<{ value?: unknown; error?: string }> {
    switch (cmd) {
      case 'rns_nomad': {
        const request = args.request as Record<string, unknown>
        if (request.op === 'space') return { value: { free: 100000000 } }
        if (request.op === 'site' || request.op === 'publish' || request.op === 'unpublish')
          return { value: { active: request.op === 'publish', address: 'fa'.repeat(16) } }
        return this.invoke('rns_' + request.op, request)
      }
      case 'rns_start':
        this.channel = (args.onEvent as { __channel: number }).__channel
        return {
          value: { address: RnsBridge.ADDRESS, codec2: true, identityHash: 'b2'.repeat(16) },
        }
      case 'rns_status':
        return {
          value: {
            running: true,
            interfaces: [{ name: 'LAN', kind: 'auto', online: true, rxBytes: 0, txBytes: 0 }],
            paths: 1,
            propagationNode: null,
          },
        }
      case 'rns_send': {
        const id = `lxm-${this.nextId++}`
        this.sent.push({
          id,
          to: args.to as string,
          content: args.content as string,
          attachments: args.attachments as Array<{ kind: string; name: string; data: string }>,
          custom: args.custom as { kind: string; data: string } | null,
        })
        return { value: { id } }
      }
      case 'rns_learn':
        this.learned[args.dest as string] = args.key as string
        return { value: null }
      case 'rns_page': {
        const request = {
          node: args.node as string,
          path: args.path as string,
          data: args.data as Record<string, string>,
        }
        this.pageRequests.push(request)
        const page = this.pages[request.path]
        return page
          ? { value: { content: page(request.data), binary: false } }
          : { error: 'rns_timeout' }
      }
      case 'rns_paths':
        return { value: this.paths }
      case 'rns_download': {
        const path = args.path as string
        this.downloads.push({ node: args.node as string, path })
        if (this.refused.has(path)) {
          return { value: { kind: 'page', content: '>Нет доступа', binary: false } }
        }
        this.emit({ kind: 'progress', received: 1, total: 4 })
        return { value: { kind: 'saved', name: path.split('/').pop(), size: 1024 } }
      }
      case 'rns_paper':
        return {
          value: { uri: `lxm://${Buffer.from(args.content as string).toString('base64url')}` },
        }
      case 'rns_ingest':
        this.ingested.push(args.uri as string)
        return { value: null }
      case 'rns_sync':
        this.legacySyncs++
        return { error: 'unsafe legacy command' }
      case 'rns_sync_confirmed':
        this.syncRequest = args.request as number
        this.syncs++
        if (this.syncError) return { error: this.syncError }
        return { value: null }
      case 'rns_stop':
      case 'rns_announce':
      case 'rns_set_propagation_node':
        return { value: null }
      default:
        return { error: `not_mocked: ${cmd}` }
    }
  }
}

/**
 * Модуль mesh-сетей приложения для компьютера (src-tauri/src/mesh): в тесте —
 * его состояние; радио и узел за ним — в Bridge.
 */
export class MeshModule {
  installs = 0

  constructor(public installed = true) {}

  invoke(cmd: string): { value?: unknown; error?: string } | null {
    switch (cmd) {
      case 'mesh_module_status':
        return {
          value: {
            supported: true,
            installed: this.installed,
            current: this.installed,
            installing: false,
            running: this.installed,
            size: 2_300_000,
          },
        }
      case 'mesh_module_install':
        this.installs++
        this.installed = true
        return { value: null }
      default:
        // Без модуля радио и узел не отвечают — как у приложения.
        return this.installed ? null : { error: 'mesh_module_missing' }
    }
  }
}

/** Подменить Tauri: команды — в тест, Channel — через transformCallback. */
export async function installTauriMock(
  page: Page,
  bridge: Bridge,
  meshModule = new MeshModule()
): Promise<void> {
  await page.exposeFunction(
    '__meshBridge',
    async (cmd: string, args: string) =>
      meshModule.invoke(cmd) ?? bridge.invoke(cmd, JSON.parse(args) as Record<string, unknown>)
  )
  await page.evaluate(() => {
    const callbacks = new Map<number, (message: unknown) => void>()
    let next = 1
    const internals = {
      transformCallback(cb: (message: unknown) => void) {
        const id = next++
        callbacks.set(id, cb)
        return id
      },
      unregisterCallback(id: number) {
        callbacks.delete(id)
      },
      async invoke(cmd: string, args: Record<string, unknown> = {}) {
        const plain: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(args)) {
          const isChannel =
            !!value && typeof value === 'object' && 'id' in value && 'onmessage' in value
          plain[key] = isChannel ? { __channel: (value as { id: number }).id } : value
        }
        const result = await window.__meshBridge!(cmd, JSON.stringify(plain))
        // Команды Tauri отказывают строкой «код: подробности».
        if (result.error) throw result.error
        return result.value
      },
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    }
    Object.assign(window, { __TAURI_INTERNALS__: internals })
    window.__meshDeliver = (channel, index, message) => callbacks.get(channel)?.({ index, message })
  })
}

export async function signIn(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Войти' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' })
  await dialog.locator('input, textarea').first().fill(MNEMONIC)
  await dialog.getByRole('button', { name: 'Войти' }).click()
  await expect(dialog).toBeHidden({ timeout: 30_000 })
}

export { goTo } from './designs'
