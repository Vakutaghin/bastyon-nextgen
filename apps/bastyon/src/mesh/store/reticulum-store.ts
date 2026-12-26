/**
 * Узел Reticulum (десктоп): свой адрес LXMF, интерфейсы, кто объявился в
 * сети, узел доставки. Переписка LXMF уходит в mesh-chat-store, как у радио.
 *
 * Identity выводится из ключа аккаунта (reticulum/identity.ts): мнемоника
 * восстанавливает и адрес Reticulum. Настройки (хабы, LAN, RNode, узел
 * доставки) — на аккаунт, в localStorage; чистятся при выходе.
 *
 * В режиме Tor интерфейсы, которые ходят в интернет или LAN (TCP к хабу,
 * AutoInterface), не поднимаются — как IPFS: остаётся только радио (RNode).
 */

import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import { useAuthStore } from '@/blockchain'
import { RNS_CONFIG_PREFIX } from '@/blockchain/constants/storage'
import { useRnsConfig, type RnsConfig } from './rns-config'
import { useMeshModuleStore } from '@/stores/mesh-module-store'
import { useTorStore } from '@/stores/tor-store'
import { mergeLocations, type PeerPosition } from '../reticulum/locations'
import { accountKeyBytes, deriveRnsIdentity } from '../reticulum/identity'
import {
  isRnsAvailable,
  rnsAnnounce,
  rnsSetPropagationNode,
  rnsStart,
  rnsStatus,
  rnsStop,
  type RnsAspect,
  type RnsEvent,
  type RnsInterface,
  type RnsInterfaceStatus,
} from '../reticulum/rns-api'
import { useRrcStore } from './rrc-store'
import { useMeshChatStore } from './mesh-chat-store'
import { lxmfSignature } from '../reticulum/signature'
import { useMeshRoutesStore } from './mesh-routes-store'
import { deliveryMinutes, useRnsDelivery } from './rns-delivery'
import { meshErrorCode } from './radio-common'

export type { RnsConfig }
export type RnsStatusName = 'idle' | 'starting' | 'running' | 'stopping'

export interface RnsPeer {
  /** Адрес (destination hash), hex. */
  dest: string
  identity: string
  name: string | null
  hops: number | null
  /** Когда слышали announce, мс. */
  seen: number
  aspect: RnsAspect
}

/** Сколько объявившихся узлов помнить (самые свежие). */
const MAX_PEERS = 500

/** Как часто обновлять счётчики интерфейсов, пока узел работает. */
const STATUS_EVERY_MS = 30_000

/**
 * Если интерфейс не запустился и других рабочих путей нет, повторяем
 * запуск с растущей паузой. TCP-клиент сам восстанавливает соединение.
 */
const RESTART_DELAYS_MS = [60_000, 120_000, 300_000, 600_000, 900_000]

/** Интерфейсы, которые можно поднять в текущем режиме сети. */
export function allowedInterfaces(list: RnsInterface[], tor: boolean): RnsInterface[] {
  // rns-net interprets a "tcp:" serial path as a network connection.
  return list.filter((i) =>
    i.kind === 'rnode' ? typeof i.port === 'string' && !i.port.startsWith('tcp:') : !tor
  )
}

export const useReticulumStore = defineStore('reticulum', () => {
  const status = ref<RnsStatusName>('idle')
  const error = ref<string | null>(null)
  const address = ref<string | null>(null)
  const codec2 = ref(false)
  const identityHash = ref<string | null>(null)
  const { config, unsaved, ensureConfig, saveConfig, resetConfig, owner } = useRnsConfig()
  const stopFailed = ref(false)
  const startedWithTor = ref(false)
  const interfaces = ref<RnsInterfaceStatus[]>([])
  const peers = ref<RnsPeer[]>([])
  const positions = ref<PeerPosition[]>([])
  const sessionOwner = ref<string | null>(null)
  let generation = 0
  let nativeQueue = Promise.resolve()
  let refreshing = false
  const choosing = ref(false)
  const running = () => status.value === 'running' && owner() === useAuthStore().address
  const delivery = useRnsDelivery(running)
  const { syncState, syncing } = delivery
  function enqueue<T>(action: () => Promise<T>) {
    const result = nativeQueue.then(action)
    nativeQueue = result.then(
      () => {},
      () => {}
    )
    return result
  }
  /** Ход ответа узла NomadNet (страница или файл), пока он идёт ресурсом. */
  const transfer = ref<{ received: number; total: number } | null>(null)
  let statusTimer: ReturnType<typeof setInterval> | null = null
  let restartTimer: ReturnType<typeof setTimeout> | null = null
  let restartStep = 0

  /** Есть ли свой узел в этой сборке (десктоп). Проверяется при обращении. */
  const available = computed(() => isRnsAvailable())
  const contacts = computed(() => peers.value.filter((p) => p.aspect === 'lxmf.delivery'))
  const nomadNodes = computed(() => peers.value.filter((p) => p.aspect === 'nomadnetwork.node'))
  const propagationNodes = computed(() =>
    peers.value.filter((p) => p.aspect === 'lxmf.propagation')
  )
  function peerName(dest: string): string | null {
    return peers.value.find((p) => p.dest === dest)?.name ?? null
  }

  function onEvent(ev: RnsEvent): void {
    const chat = useMeshChatStore()
    switch (ev.kind) {
      case 'announce': {
        const known = peers.value.find((p) => p.dest === ev.dest && p.aspect === ev.aspect)
        const rest = peers.value.filter((p) => p !== known)
        const peer: RnsPeer = {
          dest: ev.dest,
          identity: ev.identity,
          // Ответ на запрос пути приходит announce-ом без имени — прежнее не терять.
          name: ev.name ?? known?.name ?? null,
          hops: ev.hops,
          seen: ev.heard ? Math.round(ev.heard * 1000) : Date.now(),
          aspect: ev.aspect,
        }
        peers.value = [peer, ...rest].sort((a, b) => b.seen - a.seen).slice(0, MAX_PEERS)
        if (ev.aspect === 'lxmf.delivery' && address.value && ev.name) {
          void chat.syncLxmfPeer(address.value, ev.dest, ev.name)
        }
        break
      }
      case 'message': {
        const id = generation
        if (address.value && lxmfSignature(ev) !== 'invalid')
          void chat.receiveLxmf(
            ev,
            address.value,
            peerName(ev.from),
            () => id === generation && running(),
            (samples) => {
              const routes = useMeshRoutesStore()
              positions.value = mergeLocations(
                positions.value,
                ev.from,
                address.value!,
                samples,
                (source) => routes.acceptsLxmf(source, true),
                Math.floor(Date.now() / 1000)
              )
            }
          )
        break
      }
      case 'state':
        chat.updateLxmfState(ev.id, ev.state, ev.reason)
        break
      case 'interface':
        interfaces.value = interfaces.value.map((i) =>
          i.name === ev.name ? { ...i, online: ev.online } : i
        )
        delivery.connection(interfaces.value)
        break
      case 'sync':
        delivery.event(ev)
        break
      case 'progress':
        transfer.value = { received: ev.received, total: ev.total }
        break
    }
  }

  /** Поднять узел с настройками аккаунта. Возвращает код ошибки или null. */
  async function start(): Promise<string | null> {
    ensureConfig()
    if (!isRnsAvailable()) return 'unsupported'
    if (stopFailed.value) return 'rns_stop_failed'
    if (status.value === 'running' || status.value === 'starting') return null
    const auth = useAuthStore()
    const key = accountKeyBytes(auth.keyPair?.privateKey)
    if (!key) {
      error.value = 'no_account_key'
      return error.value
    }
    clearTimers()
    const id = ++generation
    const startedFor = owner()
    const current = () => id === generation && startedFor === owner() && startedFor === auth.address
    status.value = 'starting'
    error.value = null
    return enqueue(async () => {
      if (!current()) return 'cancelled'
      // A previous account's stop may still have been queued at start().
      if (stopFailed.value) {
        status.value = 'idle'
        return 'rns_stop_failed'
      }
      try {
        await useMeshChatStore().ensureLoaded()
        const identity = await deriveRnsIdentity(key)
        if (!current()) return 'cancelled'
        const pending: RnsEvent[] = []
        const tor = useTorStore().wantsTor
        const started = await rnsStart(
          {
            identity,
            displayName: config.value.displayName || 'Bastyon',
            interfaces: allowedInterfaces(config.value.interfaces, tor),
            propagationNode: config.value.propagationNode,
          },
          (ev) => {
            if (!current()) return
            if (status.value === 'starting') pending.push(ev)
            else if (running()) onEvent(ev)
          }
        )
        if (!current()) return 'cancelled'
        startedWithTor.value = tor
        sessionOwner.value = startedFor
        address.value = started.address
        identityHash.value = started.identityHash
        codec2.value = started.codec2 === true
        status.value = 'running'
        // Restore only hubs with explicit consent, even if the mesh page is closed.
        useRrcStore()
        delivery.configure(config.value.propagationNode, config.value.syncMinutes)
        pending.forEach(onEvent)
        // Ключи собеседников по mesh-маршрутам — узлу сразу.
        useMeshRoutesStore().teachNode()
        statusTimer ??= setInterval(() => void refreshStatus(), STATUS_EVERY_MS)
        await refreshStatus()
        return null
      } catch (e) {
        if (!current()) return 'cancelled'
        status.value = 'idle'
        error.value = meshErrorCode(e)
        return error.value
      }
    })
  }

  function clearTimers(): void {
    if (statusTimer) clearInterval(statusTimer)
    if (restartTimer) clearTimeout(restartTimer)
    statusTimer = null
    restartTimer = null
  }

  function stopNode(restarting: boolean): Promise<void> {
    const id = ++generation
    clearTimers()
    sessionOwner.value = null
    positions.value = []
    delivery.stop()
    useMeshChatStore().interruptLxmf?.()
    refreshing = false
    choosing.value = false
    interfaces.value = []
    transfer.value = null
    if (!restarting) restartStep = 0
    if (status.value === 'idle' && !stopFailed.value) return nativeQueue
    if (status.value === 'stopping')
      return nativeQueue.then(() => {
        if (id === generation) status.value = 'idle'
      })
    status.value = 'stopping'
    return enqueue(async () => {
      try {
        await rnsStop()
        stopFailed.value = false
      } catch {
        stopFailed.value = true
      }
      if (id === generation) status.value = 'idle'
    })
  }

  function stop() {
    return stopNode(false)
  }

  function relinquish() {
    ensureConfig()
    config.value = { ...config.value, autostart: false }
    saveConfig()
    return stop()
  }

  async function restart() {
    const stopped = stopNode(true)
    const id = generation
    await stopped
    if (id !== generation || stopFailed.value || owner() !== useAuthStore().address) return
    const result = await start()
    if (
      result &&
      generation === id + 1 &&
      owner() === useAuthStore().address &&
      ![
        'cancelled',
        'unsupported',
        'no_account_key',
        'rns_bad_address',
        'rns_bad_key',
        'rns_bad_config',
        'rns_invalid_config',
        'bad_interface',
        'mesh_module_outdated',
      ].includes(result)
    )
      scheduleRestart(true)
  }

  // Tor включили при работающем узле: интернет-хабы шли бы мимо Tor, а
  // фильтр интерфейсов срабатывает только при запуске — перезапускаем.
  watch(
    () => useTorStore().wantsTor,
    (on) => {
      if (!on || !['running', 'starting'].includes(status.value)) return
      if (
        allowedInterfaces(config.value.interfaces, true).length === config.value.interfaces.length
      ) {
        return
      }
      void restart()
    },
    { flush: 'sync' }
  )

  async function refreshStatus(): Promise<void> {
    if (!running() || refreshing) return
    const id = generation
    refreshing = true
    try {
      const s = await rnsStatus()
      if (id !== generation || !running()) return
      interfaces.value = s.running ? s.interfaces : []
      delivery.connection(interfaces.value)
      // An unavailable local address must not tear down other live paths.
      const missing = s.interfaces.some((i) => i.started === false)
      scheduleRestart(
        !s.running ||
          (missing &&
            !s.interfaces.some(
              (i) => i.started !== false && (i.online || (i.kind === 'server' && i.started))
            ))
      )
    } catch {
      if (id !== generation || !running()) return
      delivery.connection([])
      scheduleRestart(true)
    } finally {
      if (id === generation) refreshing = false
    }
  }

  /** Перезапустить узел позже, если какой-то интерфейс так и не поднялся. */
  function scheduleRestart(missing: boolean): void {
    if (!missing) {
      // Всё поднялось — назначенный перезапуск больше не нужен.
      restartStep = 0
      if (restartTimer) clearTimeout(restartTimer)
      restartTimer = null
      return
    }
    if (restartTimer) return
    const delay = RESTART_DELAYS_MS[Math.min(restartStep, RESTART_DELAYS_MS.length - 1)]!
    restartStep++
    const scheduled = generation
    restartTimer = setTimeout(() => {
      restartTimer = null
      if (generation !== scheduled || owner() !== useAuthStore().address) return
      void restart()
    }, delay)
  }

  /** При входе в аккаунт: поднять узел, если так настроено. На компьютере узел
   *  работает в модуле mesh-сетей. Нет модуля — он скачивается сам: узел
   *  запускали при входе и до того, как mesh стал модулем, и без этого после
   *  обновления приложения сообщения Reticulum молча перестали бы приходить. */
  async function autostart(): Promise<void> {
    ensureConfig()
    const id = generation
    const current = () =>
      id === generation && owner() === useAuthStore().address && config.value.autostart
    // Не через computed `available`: он запомнил бы ответ на момент входа.
    if (
      stopFailed.value ||
      !isRnsAvailable() ||
      !config.value.autostart ||
      !['idle', 'stopping'].includes(status.value)
    )
      return
    const meshModule = useMeshModuleStore()
    if (meshModule.required) {
      await meshModule.refresh()
      if (!current()) return
      if (!meshModule.installed && !(meshModule.supported && (await meshModule.install()))) return
    }
    if (current()) await start()
  }

  /** Поменять настройки; работающий узел перезапускается с ними. */
  async function updateConfig(patch: Partial<RnsConfig>): Promise<void> {
    ensureConfig()
    if (patch.syncMinutes !== undefined)
      patch = { ...patch, syncMinutes: deliveryMinutes(patch.syncMinutes) }
    if (patch.propagationNode !== undefined && running()) {
      if (syncing.value || choosing.value) return
      const id = generation
      choosing.value = true
      delivery.configure(null, 0)
      try {
        await rnsSetPropagationNode(patch.propagationNode)
        if (id !== generation || !running()) return
      } catch (e) {
        if (id === generation)
          delivery.configure(config.value.propagationNode, config.value.syncMinutes)
        throw e
      } finally {
        if (id === generation) choosing.value = false
      }
    }
    config.value = { ...config.value, ...patch }
    saveConfig()
    if (
      (patch.interfaces ||
        patch.displayName !== undefined ||
        (patch.propagationNode !== undefined && status.value === 'starting')) &&
      ['running', 'starting'].includes(status.value)
    ) {
      await restart()
    } else if (
      running() &&
      !choosing.value &&
      (patch.propagationNode !== undefined || patch.syncMinutes !== undefined)
    ) {
      delivery.configure(config.value.propagationNode, config.value.syncMinutes)
    }
  }

  async function announce(): Promise<void> {
    if (running()) await rnsAnnounce()
  }

  async function sync(): Promise<void> {
    await delivery.sync()
  }

  /** Смена аккаунта или выход: узел останавливается, состояние чистится. */
  async function reset(): Promise<void> {
    const stopped = stop()
    address.value = null
    identityHash.value = null
    peers.value = []
    syncState.value = null
    transfer.value = null
    error.value = null
    resetConfig()
    await stopped
  }

  return {
    available,
    positions,
    sessionOwner,
    unsaved,
    stopFailed,
    relinquish,
    startedWithTor,
    status,
    error,
    address,
    identityHash,
    codec2: computed(() => status.value === 'running' && codec2.value),
    profile: computed(() => {
      const active = useAuthStore().address ?? null
      return status.value === 'idle' || owner() === active ? active : null
    }),
    offlineNomad: computed(() => {
      const account = useAuthStore().address
      if (!account || status.value !== 'idle') return false
      try {
        return !!localStorage.getItem(RNS_CONFIG_PREFIX + 'NOMAD_' + account)
      } catch {
        return false
      }
    }),
    config,
    interfaces,
    peers,
    contacts,
    nomadNodes,
    propagationNodes,
    syncState,
    syncing,
    choosing,
    transfer,
    ensureConfig,
    peerName,
    start,
    stop,
    autostart,
    refreshStatus,
    updateConfig,
    announce,
    sync,
    reset,
  }
})
