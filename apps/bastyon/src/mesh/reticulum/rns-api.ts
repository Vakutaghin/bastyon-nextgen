/**
 * Узел Reticulum: на десктопе — команды `rns_*` (src-tauri/src/mesh, модуль
 * mesh-сетей), на Android — плагин MeshRns (capacitor-rns.ts). Сам стек (rns-net + lxmf-rs,
 * src-tauri/crates/bastyon-rns) один и тот же, в Rust; сюда приходят события —
 * announce, сообщения LXMF, их судьба, состояние интерфейсов (на десктопе —
 * через Tauri Channel, только этому окну).
 */

import type { Channel } from '@tauri-apps/api/core'
import { RadioError, radioErrorFrom } from '../radio/types'
import { confirmedCommand } from './confirmed-command'

/** В режиме Tor разрешен только RNode по USB. */
export type RnsInterface =
  | { kind: 'tcp'; host: string; port: number }
  | { kind: 'modem'; host: string; port: number }
  | { kind: 'server'; host: string; port: number }
  | { kind: 'auto' }
  | {
      kind: 'rnode'
      port: string
      frequency: number
      bandwidth: number
      spreadingFactor: number
      codingRate: number
      txPower: number
    }

export type RnsMethod = 'auto' | 'opportunistic' | 'direct' | 'propagated'

/** Данные приложения в сообщении LXMF (у Bastyon — запись связки с аккаунтом). */
export interface RnsCustom {
  kind: string
  data: string
}

/** Вложение LXMF (как у Sideband и MeshChat): байты — в base64. */
export interface RnsAttachment {
  kind: 'image' | 'file' | 'audio'
  name: string
  mime: string
  data: string
}

export interface RnsStartOptions {
  /** 64 байта: X25519 + Ed25519 (identity.ts). */
  identity: Uint8Array
  displayName: string
  interfaces: RnsInterface[]
  /** Узел доставки (propagation node) для офлайн-сообщений, hex. */
  propagationNode: string | null
}

export interface RnsStarted {
  codec2?: boolean
  /** Адрес LXMF (delivery destination), 16 байт hex — его дают собеседникам. */
  address: string
  identityHash: string
}

export interface RnsInterfaceStatus {
  name: string
  kind: RnsInterface['kind']
  /** false — интерфейс не запущен. TCP в ожидании подключения имеет started=true и online=false. */
  started?: boolean
  online: boolean
  rxBytes: number
  txBytes: number
}

export interface RnsStatus {
  running: boolean
  interfaces: RnsInterfaceStatus[]
  paths: number
  propagationNode: string | null
}

export type RnsAspect = 'lxmf.delivery' | 'lxmf.propagation' | 'nomadnetwork.node'

/** Путь из таблицы путей узла (обзор сети). */
export interface RnsPath {
  dest: string
  hops: number
  /** Следующий транспортный узел (hex identity), если путь не прямой. */
  via: string | null
  /** Наш интерфейс (имя из настроек), откуда пришёл путь. */
  interface: string
  kind: RnsInterface['kind'] | ''
  /** Секунды Unix. */
  updated: number
  expires: number
}

export type RnsEvent =
  | {
      kind: 'announce'
      aspect: RnsAspect
      dest: string
      identity: string
      name: string | null
      hops: number | null
      /** Когда услышан, секунды; у адресов из прошлых запусков — давно. */
      heard?: number | null
    }
  | {
      kind: 'message'
      receipt?: string
      id: string
      from: string
      title: string
      content: string
      /** Секунды по часам отправителя. */
      timestamp: number
      signed: boolean
      /** Отсутствует в старых модулях, где false неоднозначно. */
      signature?: 'verified' | 'invalid' | 'unknown'
      method: string
      attachments?: RnsAttachment[]
      custom?: RnsCustom | null
      fields?: {
        locations?: import('./locations').LocationSample[]
        replyTo?: string
        quote?: string
        reactionTo?: string
        reaction?: string
        commentFor?: string
        continuationOf?: string
        renderer?: number
      }
    }
  | {
      kind: 'state'
      id: string
      state: 'sending' | 'sent' | 'delivered' | 'failed'
      reason?: string
    }
  | { kind: 'interface'; name: string; online: boolean }
  | {
      kind: 'sync'
      request?: number
      reason?: 'rns_sync_refused' | 'mesh_module_stopped'
      state: 'idle' | 'requesting' | 'receiving' | 'done' | 'failed'
      received: number
    }
  /** Ход ответа узла NomadNet, который идёт ресурсом: частей из скольких. */
  | { kind: 'progress'; received: number; total: number }

/** Чем кончилось скачивание файла NomadNet. */
export type RnsDownload =
  | { kind: 'saved'; name: string; size: number }
  | { kind: 'cancelled' }
  /** Узел ответил страницей (например, отказом). */
  | { kind: 'page'; content: string; binary: boolean }

function onAndroid(): boolean {
  const cap = (window as Window & { Capacitor?: { getPlatform?: () => string } }).Capacitor
  return cap?.getPlatform?.() === 'android'
}

/** Свой узел есть в десктопе (Tauri: macOS, Linux, Windows) и на Android. */
export function isRnsAvailable(): boolean {
  if (typeof window === 'undefined') return false
  if ('__TAURI_INTERNALS__' in window) return true
  return onAndroid()
}

/**
 * RNode по USB: везде, где есть узел, кроме Windows — там у rns-net нет
 * последовательного порта (termios), только хабы по TCP и локальная сеть.
 */
export function isRnodeSupported(): boolean {
  return isRnsAvailable() && !/windows/i.test(navigator.userAgent || '')
}

async function android() {
  const mod = await import('./capacitor-rns')
  if (!mod.isCapacitorRnsAvailable()) throw radioErrorFrom(new Error('unsupported'))
  return mod
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import('@tauri-apps/api/core')
  try {
    return await tauriInvoke<T>(cmd, args)
  } catch (e) {
    throw radioErrorFrom(e)
  }
}

export async function rnsStart(
  options: RnsStartOptions,
  onEvent: (ev: RnsEvent) => void
): Promise<RnsStarted> {
  if (onAndroid()) return (await android()).start(options, onEvent)
  const { Channel: TauriChannel } = await import('@tauri-apps/api/core')
  const channel: Channel<RnsEvent> = new TauriChannel<RnsEvent>()
  channel.onmessage = onEvent
  return invoke<RnsStarted>('rns_start', {
    options: {
      identity: Array.from(options.identity),
      displayName: options.displayName,
      interfaces: options.interfaces,
      propagationNode: options.propagationNode,
    },
    onEvent: channel,
  }).catch((error: unknown) => {
    // Older protocol 1 modules reject the new interface variants.
    if (
      radioErrorFrom(error).code === 'bad_args' &&
      options.interfaces.some((i) => i.kind === 'server' || i.kind === 'modem')
    ) {
      throw new RadioError('mesh_module_outdated')
    }
    throw error
  })
}

export const rnsStop = async (): Promise<void> =>
  onAndroid() ? (await android()).stop() : invoke('rns_stop')

export const rnsStatus = async (): Promise<RnsStatus> =>
  onAndroid() ? (await android()).status() : invoke('rns_status')

export const rnsAnnounce = async (): Promise<void> =>
  onAndroid() ? (await android()).announce() : invoke('rns_announce')

/** Обзор сети: куда узел знает дорогу, через кого и по какому интерфейсу. */
export const rnsPaths = async (): Promise<RnsPath[]> =>
  onAndroid() ? (await android()).paths() : invoke('rns_paths')

export const rnsSend = async (
  to: string,
  content: string,
  method: RnsMethod = 'auto',
  title = '',
  attachments: RnsAttachment[] = [],
  custom?: RnsCustom
): Promise<{ id: string }> =>
  onAndroid()
    ? (await android()).send(to, content, method, title, attachments, custom)
    : invoke('rns_send', { to, content, title, method, attachments, custom: custom ?? null })

/** Запомнить ключ адресата из проверенной записи связки: писать можно до его announce. */
export const rnsLearn = async (dest: string, key: string): Promise<void> =>
  onAndroid() ? (await android()).learn(dest, key) : invoke('rns_learn', { dest, key })

/** Бумажное сообщение адресату: ссылка `lxm://` для QR-кода или текста. */
export const rnsPaper = async (to: string, content: string): Promise<{ uri: string }> =>
  onAndroid() ? (await android()).paper(to, content) : invoke('rns_paper', { to, content })

/** Открыть бумажное сообщение (`lxm://…`): оно придёт событием `message`. */
export const rnsIngest = async (uri: string): Promise<void> =>
  onAndroid() ? (await android()).ingest(uri) : invoke('rns_ingest', { uri })

export const rnsRequestPath = async (to: string): Promise<void> =>
  onAndroid() ? (await android()).requestPath(to) : invoke('rns_request_path', { to })

export const rnsSetPropagationNode = async (hash: string | null): Promise<void> =>
  onAndroid()
    ? (await android()).setPropagationNode(hash)
    : invoke('rns_set_propagation_node', { hash })

export const rnsSync = async (request: number): Promise<void> =>
  onAndroid()
    ? (await android()).syncConfirmed(request)
    : confirmedCommand(() => invoke('rns_sync_confirmed', { request }))

export const rnsStored = async (receipt: string): Promise<void> =>
  onAndroid()
    ? (await android()).stored(receipt)
    : confirmedCommand(() => invoke('rns_stored', { receipt }))

/** Страница NomadNet: запрос `path` у узла по Link; ответ — micron или файл. */
export const rnsPage = async (
  node: string,
  path: string,
  data: Record<string, string> = {}
): Promise<{ content: string; binary: boolean }> =>
  onAndroid() ? (await android()).page(node, path, data) : invoke('rns_page', { node, path, data })

/**
 * Файл NomadNet (`/file/…`): узел отдаёт его по Link, затем системное окно
 * «Сохранить как». Ход — событиями `progress`.
 */
export const rnsDownload = async (node: string, path: string): Promise<RnsDownload> =>
  onAndroid() ? (await android()).download(node, path) : invoke('rns_download', { node, path })

export async function nomadRequest<T>(
  owner: string,
  op: string,
  args: Record<string, unknown> = {}
): Promise<T> {
  const request = { ...args, owner, op }
  try {
    return onAndroid()
      ? await (await android()).nomad<T>(request)
      : await invoke<T>('rns_nomad', { request })
  } catch (e) {
    if (radioErrorFrom(e).code === 'unknown_command') throw new RadioError('mesh_module_outdated')
    throw e
  }
}
