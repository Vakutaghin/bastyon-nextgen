/**
 * Подключённое радио Meshtastic: соединение, свой узел, узлы сети, каналы и
 * настройки радио. Живёт отдельно от страниц — радио остаётся на связи, пока
 * пользователь ходит по приложению; входящие уходят в mesh-chat-store.
 *
 * Протокол (протобуфы, ~150 КБ) грузится при первом подключении, а не вместе
 * с мессенджером.
 *
 * Пропало соединение само (кабель, питание, перезагрузка после смены
 * региона) — переподключаемся несколько раз с растущей паузой. Отключил
 * пользователь — нет.
 */

import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'

import { useRadioConnection } from './radio-connection'
import { nodeKey } from '../ids'
import type { MtLoRa, MtMetadata, MtNode } from '../meshtastic/codec'
import type {
  MeshtasticSession,
  MtSelf,
  MtSessionChannel,
  MtSessionOptions,
} from '../meshtastic/session'
import { openPacketLink, targetLabel } from '../radio/open-link'
import { radioErrorFrom } from '../radio/types'
import { useMeshChatStore } from './mesh-chat-store'

/** Настройки сеанса (ожидания подтверждений); тесты их укорачивают. */
export const MESHTASTIC_SESSION_OPTIONS: MtSessionOptions = {}

export const useMeshtasticConnectionStore = defineStore('meshtastic-connection', () => {
  const settings = shallowRef<Partial<MeshtasticSession['settings']>>({})
  const measurements = shallowRef<MeshtasticSession['measurements']>()
  const localNode = shallowRef<MtNode>()
  const self = ref<MtSelf | null>(null)
  const metadata = ref<MtMetadata | null>(null)
  const lora = ref<MtLoRa | null>(null)
  const nodes = ref<MtNode[]>([])
  const channels = ref<MtSessionChannel[]>([])
  const battery = ref<{ level: number | null; voltage: number | null } | null>(null)
  /** Последнее сообщение прошивки для пользователя (ключ, регион…). */
  const notice = ref<string | null>(null)
  /** Радио перезагружается после смены настроек — ждём его обратно. */
  const rebooting = ref(false)
  const {
    status,
    error,
    target,
    session,
    sessionOwner,
    lastDevice,
    refreshLastDevice,
    autoConnect,
    autostart,
    connect,
    disconnect,
    resetConnection,
  } = useRadioConnection<MeshtasticSession>({
    wire,
    identity: (s) => nodeKey(s.self.nodeNum) + (s.self.publicKey ?? ''),
    network: 'meshtastic',
    async open(to) {
      const { MeshtasticSession } = await import('../meshtastic/session')
      return MeshtasticSession.create(await openPacketLink(to), MESHTASTIC_SESSION_OPTIONS)
    },
    ready(s) {
      syncFromSession(s)
      rebooting.value = false
      syncNames(s)
    },
    rebooting: () => rebooting.value,
    idle() {
      battery.value = null
      measurements.value = undefined
      localNode.value = undefined
      settings.value = {}
      rebooting.value = false
    },
  })

  const selfKey = computed(() => (self.value ? nodeKey(self.value.nodeNum) : null))
  const label = computed(() => (target.value ? targetLabel(target.value) : ''))
  const regionUnset = computed(() => !!lora.value && lora.value.region === 0)

  function sortedNodes(s: MeshtasticSession): MtNode[] {
    return [...s.nodes.values()]
      .filter((n) => n.num !== s.self.nodeNum)
      .sort((a, b) => b.lastHeard - a.lastHeard)
  }

  function syncFromSession(s: MeshtasticSession): void {
    self.value = { ...s.self }
    metadata.value = s.metadata
    settings.value = s.settings
    measurements.value = s.measurements
    localNode.value = s.node(s.self.nodeNum)
    battery.value = {
      level: localNode.value?.battery ?? null,
      voltage: localNode.value?.voltage ?? null,
    }
    lora.value = s.lora
    nodes.value = sortedNodes(s)
    channels.value = [...s.channels]
  }

  function syncNames(s: MeshtasticSession): void {
    void useMeshChatStore().syncMeshtasticPeers(
      nodeKey(s.self.nodeNum),
      (num) => {
        const user = s.node(num)?.user
        return user ? { name: s.nodeName(num), publicKey: user.publicKey } : null
      },
      channels.value
    )
  }

  function wire(s: MeshtasticSession, live: () => boolean): void {
    const chat = useMeshChatStore()
    s.on('message', (m) => {
      if (live()) void chat.receiveMeshtastic(m, s.self.nodeNum)
    })
    s.on('diagnostics', () => {
      if (live()) measurements.value = s.measurements
    })
    s.on('nodes', () => {
      if (!live() || !s.self) return
      localNode.value = s.node(s.self.nodeNum)
      nodes.value = sortedNodes(s)
      syncNames(s)
    })
    s.on('channels', () => {
      if (!live()) return
      channels.value = [...s.channels]
      syncNames(s)
    })
    s.on('self', () => {
      if (live()) self.value = { ...s.self }
    })
    s.on('config', () => {
      if (live()) {
        lora.value = s.lora
        settings.value = s.settings
      }
    })
    s.on('battery', (level, voltage) => {
      if (live()) battery.value = { level, voltage }
    })
    s.on('notification', (text) => {
      if (live()) notice.value = text
    })
  }

  function requireSession(): MeshtasticSession {
    const s = session.value
    if (!s) throw radioErrorFrom('not_connected')
    return s
  }

  /**
   * Регион и пресет. Радио перезагрузится, соединение восстановится само.
   * Возвращает true, если ждём перезагрузки.
   */
  async function setRadio(patch: { region?: number; modemPreset?: number }): Promise<boolean> {
    const s = requireSession()
    const reboots = await s.setLoRa(patch)
    lora.value = s.lora
    if (reboots) rebooting.value = true
    return reboots
  }

  async function rename(longName: string, shortName: string): Promise<void> {
    const s = requireSession()
    await s.setOwner(longName, shortName)
    self.value = { ...s.self }
  }

  async function addChannel(name: string, psk: Uint8Array): Promise<number> {
    const s = requireSession()
    const index = await s.addChannel(name, psk)
    channels.value = [...s.channels]
    return index
  }

  async function removeChannel(index: number): Promise<void> {
    const s = requireSession()
    await s.removeChannel(index)
    channels.value = [...s.channels]
  }

  function channelUrl(index: number): string | null {
    return session.value?.channelUrl(index) ?? null
  }

  /** Попросить у узла имя и ключ (для ЛС нужен его ключ). */
  async function requestNodeInfo(num: number): Promise<void> {
    await requireSession().requestNodeInfo(num)
  }

  async function removeNode(num: number): Promise<void> {
    const s = requireSession()
    await s.removeNode(num)
    nodes.value = sortedNodes(s)
  }

  async function setFavorite(num: number, favorite: boolean): Promise<void> {
    const s = requireSession()
    await s.setFavorite(num, favorite)
    nodes.value = sortedNodes(s)
  }

  function dismissNotice(): void {
    notice.value = null
  }

  /** Смена аккаунта или выход: радио отключается, состояние чистится. */
  async function reset(): Promise<void> {
    const closed = resetConnection()
    self.value = null
    metadata.value = null
    lora.value = null
    nodes.value = []
    channels.value = []
    notice.value = null
    await closed
  }

  return {
    sessionOwner,
    status,
    error,
    target,
    label,
    self,
    selfKey,
    metadata,
    lora,
    regionUnset,
    nodes,
    channels,
    battery,
    notice,
    rebooting,
    session,
    lastDevice,
    refreshLastDevice,
    autoConnect,
    autostart,
    connect,
    disconnect,
    setRadio,
    rename,
    addChannel,
    localNode,
    settings,
    measurements,
    removeChannel,
    channelUrl,
    requestNodeInfo,
    removeNode,
    setFavorite,
    dismissNotice,
    reset,
  }
})
