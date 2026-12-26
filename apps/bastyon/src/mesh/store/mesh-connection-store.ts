/**
 * Подключённое радио MeshCore: соединение, сведения об узле, контакты
 * и каналы. Живёт отдельно от страниц — радио остаётся на связи, пока
 * пользователь ходит по приложению; входящие уходят в mesh-chat-store.
 *
 * Пропало соединение само (кабель, питание, вышли из зоны Bluetooth) —
 * переподключаемся несколько раз с растущей паузой. Отключил пользователь —
 * нет.
 */

import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { useRadioConnection } from './radio-connection'
import type { McBattery, McContact, McDeviceInfo, McSelfInfo } from '../meshcore/codec'
import type { RadioSettings } from '../meshcore/settings'
import { ADV_TYPE } from '../meshcore/constants'
import { hashtagSecret, normalizeHashtag, randomChannelSecret } from '../meshcore/channels'
import { MeshCoreSession, type SessionChannel, type SessionOptions } from '../meshcore/session'
import { openFrameLink, targetLabel } from '../radio/open-link'
import { radioErrorFrom } from '../radio/types'
import { useMeshChatStore } from './mesh-chat-store'
export { meshErrorCode, RECONNECT_DELAYS, type MeshConnectionStatus } from './radio-common'

/** Настройки сеанса с радио (повторы, ожидание ACK); тесты их укорачивают. */
export const MESH_SESSION_OPTIONS: SessionOptions = { appName: 'Bastyon' }

export const useMeshConnectionStore = defineStore('mesh-connection', () => {
  const self = ref<McSelfInfo | null>(null)
  const device = ref<McDeviceInfo | null>(null)
  const contacts = ref<McContact[]>([])
  const channels = ref<SessionChannel[]>([])
  const discovered = ref<McContact[]>([])
  const battery = ref<McBattery | null>(null)
  const contactsFull = ref(false)
  /** Комнаты, в которые вошли за этот сеанс радио (ключ → администратор ли). */
  const rooms = ref<Record<string, { isAdmin: boolean }>>({})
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
  } = useRadioConnection<MeshCoreSession>({
    wire,
    identity: (s) => s.self.publicKey,
    network: 'meshcore',
    async open(to) {
      return MeshCoreSession.create(await openFrameLink(to), MESH_SESSION_OPTIONS)
    },
    ready(s, retry) {
      syncFromSession(s)
      contactsFull.value = false
      if (!retry) rooms.value = {}
      void useMeshChatStore().syncNames(s.self.publicKey, contacts.value, channels.value)
      void refreshBattery()
    },
    idle() {
      battery.value = null
    },
  })

  const selfKey = computed(() => self.value?.publicKey.slice(0, 12) ?? null)
  const label = computed(() => (target.value ? targetLabel(target.value) : ''))
  /** С кем можно переписываться лично: узлы-собеседники, не репитеры. */
  const chatContacts = computed(() =>
    contacts.value.filter((c) => c.type === ADV_TYPE.CHAT || c.type === ADV_TYPE.ROOM)
  )

  function syncFromSession(s: MeshCoreSession): void {
    self.value = s.self
    device.value = s.device
    contacts.value = [...s.contacts.values()].sort((a, b) => b.lastAdvert - a.lastAdvert)
    channels.value = [...s.channels]
  }

  function wire(s: MeshCoreSession, live: () => boolean): void {
    const chat = useMeshChatStore()
    s.on('message', (m) => {
      if (!live()) return
      void chat.receive(m, s.self.publicKey)
    })
    s.on('contacts', () => {
      if (!live() || !s.self) return
      contacts.value = [...s.contacts.values()].sort((a, b) => b.lastAdvert - a.lastAdvert)
      discovered.value = discovered.value.filter((d) => !s.contacts.has(d.publicKey))
      void chat.syncNames(s.self.publicKey, contacts.value, channels.value)
    })
    s.on('channels', () => {
      if (!live() || !s.self) return
      channels.value = [...s.channels]
      void chat.syncNames(s.self.publicKey, contacts.value, channels.value)
    })
    s.on('discovered', (c) => {
      if (!live() || s.contacts.has(c.publicKey)) return
      discovered.value = [c, ...discovered.value.filter((d) => d.publicKey !== c.publicKey)].slice(
        0,
        50
      )
    })
    s.on('contactsFull', () => {
      if (live()) contactsFull.value = true
    })
  }

  async function refreshBattery(): Promise<void> {
    const s = session.value
    if (!s) return
    try {
      const value = await s.battery()
      if (session.value === s) battery.value = value
    } catch {
      /* старые прошивки и сбои — просто без заряда */
    }
  }

  function requireSession(): MeshCoreSession {
    const s = session.value
    if (!s) throw radioErrorFrom('not_connected')
    return s
  }

  async function sendAdvert(flood: boolean): Promise<void> {
    await requireSession().sendAdvert(flood)
  }

  async function configure(settings: RadioSettings) {
    const s = requireSession()
    try {
      await s.configure(settings)
    } finally {
      if (session.value === s) self.value = s.self
    }
  }

  async function rename(name: string): Promise<void> {
    const s = requireSession()
    await s.rename(name)
    self.value = s.self
  }

  async function addDiscovered(contact: McContact): Promise<void> {
    await requireSession().addContact(contact)
    discovered.value = discovered.value.filter((d) => d.publicKey !== contact.publicKey)
  }

  /**
   * Войти в комнату (room server). Неверный пароль комната не отвергает, а
   * молчит — тогда ошибка `login_timeout`.
   */
  async function loginRoom(publicKey: string, password: string): Promise<{ isAdmin: boolean }> {
    const s = requireSession()
    const r = await s.login(publicKey, password)
    if (!r.ok) throw radioErrorFrom('login_failed')
    rooms.value = { ...rooms.value, [publicKey]: { isAdmin: r.isAdmin } }
    return { isAdmin: r.isAdmin }
  }

  async function removeContact(publicKey: string): Promise<void> {
    await requireSession().removeContact(publicKey)
  }

  async function addHashtagChannel(tag: string): Promise<SessionChannel> {
    const name = normalizeHashtag(tag)
    return requireSession().addChannel(name, await hashtagSecret(name))
  }

  /** Приватный канал со случайным ключом или с ключом, который дал участник. */
  async function addPrivateChannel(name: string, secretHex?: string): Promise<SessionChannel> {
    const secret = (secretHex ?? randomChannelSecret()).toLowerCase()
    if (!/^[0-9a-f]{32}$/.test(secret)) throw radioErrorFrom('bad_channel_key')
    return requireSession().addChannel(name.trim(), secret)
  }

  async function removeChannel(index: number): Promise<void> {
    await requireSession().removeChannel(index)
  }

  /** Смена аккаунта или выход: радио отключается, состояние чистится. */
  async function reset(): Promise<void> {
    const closed = resetConnection()
    self.value = null
    device.value = null
    contacts.value = []
    channels.value = []
    discovered.value = []
    contactsFull.value = false
    rooms.value = {}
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
    device,
    contacts,
    chatContacts,
    channels,
    discovered,
    battery,
    contactsFull,
    rooms,
    session,
    lastDevice,
    refreshLastDevice,
    autoConnect,
    autostart,
    connect,
    disconnect,
    refreshBattery,
    sendAdvert,
    configure,
    rename,
    addDiscovered,
    loginRoom,
    removeContact,
    addHashtagChannel,
    addPrivateChannel,
    removeChannel,
    reset,
  }
})
