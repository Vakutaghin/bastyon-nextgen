/**
 * Переписка в mesh-сетях (MeshCore, Meshtastic): диалоги и сообщения
 * аккаунта, приём и отправка.
 *
 * Радио историю не хранит, поэтому всё записывается в IndexedDB (mesh-api) и
 * отсюда показывается в общем списке мессенджера (messenger-store сливает
 * эти диалоги с комнатами Matrix).
 *
 * Отправка по диалогу идёт по очереди: следующее сообщение уходит, когда
 * предыдущее радио уже приняло (или отказало). Иначе части длинного текста
 * могли бы прийти в другом порядке.
 */

import { defineStore } from 'pinia'
import { computed, reactive, ref, toRaw } from 'vue'

import { useAuthStore } from '@/blockchain'
import { exportHistory, historyPages, readHistory, type HistoryRange } from './mesh-history'
import { localRemoval } from './mesh-local-removal'
import { purgeRadio } from './radio-inbox'
import { meshReceipts } from './mesh-receipts'
import { meshAPI } from '@/db/apis/mesh-api'
import type { MeshDialogRecord, MeshMessageRecord } from '@/db/types'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import type { Dialog, Message } from '@/features/messenger/types'
import { useMeshRoutesStore } from './mesh-routes-store'
import { radioThread, nodeKey, nodeNumOf, directDialogId, parseMeshDialogId } from '../ids'
import { unverifiedId } from '../reticulum/signature'
import type { SessionChannel } from '../meshcore/session'
import type { MtSessionChannel } from '../meshtastic/session'
import { recoverInterrupted } from './mesh-delivery'
import { meshOutbox } from './mesh-outbox'
import { incomingRecord, meshReceive, type Incoming } from './mesh-receive'
import { shortKey, directFields, channelFields, roomFields } from './mesh-records'
import type { McContact } from '../meshcore/codec'
import {
  forgetMeshMedia,
  meshDialogToMessenger,
  meshMessagesToMessenger,
} from './messenger-mapping'
import { useMeshtasticConnectionStore } from './meshtastic-connection-store'
import { observePeer, peerBlocked, resolvePeer } from './meshtastic-trust'

/** Сколько ключей недавних сообщений помнить в памяти — на случай, если база недоступна. */
const RECENT_KEYS = 1000

export { attachmentsLabel } from './mesh-records'
export { LXMF_FILES as LXMF_MAX_ATTACHMENT_BYTES } from '../relations'
export type { MeshSendError } from './mesh-outbox'

export const useMeshChatStore = defineStore('mesh-chat', () => {
  const account = ref<string | null>(null)
  const dialogs = ref<MeshDialogRecord[]>([])
  /** Загруженные сообщения открытых диалогов. */
  const messages = reactive<Record<string, MeshMessageRecord[]>>({})
  const recentKeys = new Set<string>()
  let loading: Promise<void> | null = null

  const messengerDialogs = computed<Dialog[]>(() =>
    dialogs.value.map((d) => meshDialogToMessenger(d, messages[d.id]))
  )

  function find(id: string): MeshDialogRecord | undefined {
    return dialogs.value.find((d) => d.id === id)
  }

  /** Диалоги текущего аккаунта (после входа и смены аккаунта — заново). */
  async function ensureLoaded(): Promise<void> {
    const address = useAuthStore().address ?? null
    if (account.value && address !== account.value) reset()
    if (!address) return
    if (account.value === address) return loading ?? undefined
    account.value = address
    const pending = meshAPI
      .dialogs(address)
      .then(async (list) => {
        const active = () => loading === pending && useAuthStore().address === address
        if (!active()) return
        dialogs.value = list
        await receipts.restore(address, active, (saved) => {
          const existing = find(saved.id)
          if (existing) return existing
          dialogs.value.push({ ...saved, unread: 0, lastTs: 0, lastText: '', lastMine: false })
          return find(saved.id)!
        })
      })
      .finally(() => {
        if (loading === pending) loading = null
      })
    loading = pending
    return pending
  }

  function rememberKey(key: string): boolean {
    if (recentKeys.has(key)) return false
    recentKeys.add(key)
    if (recentKeys.size > RECENT_KEYS) {
      const first = recentKeys.values().next().value
      if (first !== undefined) recentKeys.delete(first)
    }
    return true
  }

  async function saveDialog(d: MeshDialogRecord): Promise<void> {
    await meshAPI.putDialog({ ...toRaw(d) })
  }

  async function createDialog(
    fields: Omit<
      MeshDialogRecord,
      'account' | 'lastTs' | 'lastText' | 'lastMine' | 'unread' | 'createdAt'
    >,
    saveWithMessage = false
  ): Promise<MeshDialogRecord> {
    if (
      fields.kind === 'direct' &&
      fields.network !== 'lxmf' &&
      fields.network !== 'rrc' &&
      fields.peerKey &&
      !fields.unverified
    ) {
      const routes = useMeshRoutesStore()
      const owner = routes.contactForDest(fields.peerKey, fields.network)
      fields.id = radioThread(fields.id, owner)
    }
    const existing = find(fields.id)
    if (existing) return existing
    const record: MeshDialogRecord = {
      ...fields,
      account: account.value ?? '',
      lastTs: 0,
      lastText: '',
      lastMine: false,
      unread: 0,
      createdAt: Date.now(),
    }
    dialogs.value = [...dialogs.value, record]
    // Тот же id радио может уже принадлежать другому аккаунту после await.
    const created = dialogs.value[dialogs.value.length - 1]!
    if (!saveWithMessage) await saveDialog(record)
    return created
  }

  // ─── Диалоги со страницы Mesh ─────────────────────────────────────────────

  /** Личный диалог с контактом радио MeshCore (для «Написать» на странице Mesh). */
  async function ensureDirectDialog(selfKey: string, contact: McContact): Promise<string> {
    await ensureLoaded()
    const d = await createDialog({
      ...directFields(
        'meshcore',
        selfKey,
        contact.publicKey,
        contact.name || shortKey(contact.publicKey)
      ),
      peerKey: contact.publicKey,
    })
    return d.id
  }

  /** Комната MeshCore (room server) — после входа на странице Mesh. */
  async function ensureRoomDialog(selfKey: string, room: McContact): Promise<string> {
    await ensureLoaded()
    const d = await createDialog({
      ...roomFields('meshcore', selfKey, room.publicKey, room.name || shortKey(room.publicKey)),
      peerKey: room.publicKey,
    })
    return d.id
  }

  async function ensureChannelDialog(selfKey: string, channel: SessionChannel): Promise<string> {
    await ensureLoaded()
    return (await createDialog(channelFields('meshcore', selfKey, channel))).id
  }

  /** Личный диалог с узлом Meshtastic. */
  /**
   * ЛС Meshtastic. `publicKey` — ключ узла для ЛС (из записи связки): с ним
   * отправка сама отдаст ключ радио (add_contact), не дожидаясь NodeInfo.
   */
  async function ensureMeshtasticDirectDialog(
    selfNum: number,
    node: { num: number; name: string; publicKey?: string }
  ): Promise<string> {
    await ensureLoaded()
    const peer = nodeKey(node.num)
    const d = await createDialog({
      ...directFields('meshtastic', nodeKey(selfNum), peer, node.name),
      peerKey: peer,
    })
    const conn = useMeshtasticConnectionStore()
    const current =
      conn.selfKey === d.selfKey ? conn.session?.node(node.num)?.user?.publicKey : null
    const changed = observePeer(d, node.publicKey)
    if (observePeer(d, current) || changed) await saveDialog(d)
    return d.id
  }

  async function ensureMeshtasticChannelDialog(
    selfNum: number,
    channel: MtSessionChannel
  ): Promise<string> {
    await ensureLoaded()
    return (await createDialog(channelFields('meshtastic', nodeKey(selfNum), channel))).id
  }

  function formerOwner(d: MeshDialogRecord) {
    const owner = d.id.split(':owner:')[1]
    return (
      !!owner &&
      d.network !== 'rrc' &&
      (!d.peerKey || useMeshRoutesStore().contactForDest(d.peerKey, d.network) !== owner)
    )
  }

  /** Имена контактов и каналов поменялись на радио MeshCore — обновить диалоги. */
  async function syncNames(
    selfKey: string,
    contacts: McContact[],
    channels: SessionChannel[]
  ): Promise<void> {
    const self = selfKey.slice(0, 12)
    for (const d of dialogs.value) {
      if (d.unverified || formerOwner(d) || d.selfKey !== self || d.network !== 'meshcore') continue
      const parsed = parseMeshDialogId(d.id)
      if (!parsed) continue
      let name = d.name
      let peerKey = d.peerKey
      if (parsed.kind === 'direct' || parsed.kind === 'room') {
        const matches = contacts.filter((x) => x.publicKey.startsWith(parsed.key))
        const c = matches.length === 1 ? matches[0] : undefined
        if (c && (!peerKey || peerKey === c.publicKey)) {
          name = c.name || name
          peerKey = c.publicKey
        }
      } else {
        const ch = channels.find((x) => x.id === parsed.key)
        if (ch) name = ch.name || name
      }
      if (name !== d.name || peerKey !== d.peerKey) {
        d.name = name
        d.peerKey = peerKey
        await saveDialog(d)
      }
    }
  }

  /**
   * То же для Meshtastic: имя и ключ узла узнаются из его NodeInfo. Ключ
   * запоминается в диалоге — пригодится, когда радио его забудет.
   */
  async function syncMeshtasticPeers(
    selfKey: string,
    peerOf: (num: number) => { name: string | null; publicKey: string | null } | null,
    channels: MtSessionChannel[]
  ): Promise<void> {
    for (const d of dialogs.value) {
      if (d.unverified || formerOwner(d) || d.selfKey !== selfKey || d.network !== 'meshtastic')
        continue
      const parsed = parseMeshDialogId(d.id)
      if (!parsed) continue
      let name = d.name
      let changed = false
      if (parsed.kind === 'direct') {
        const num = nodeNumOf(parsed.key)
        const peer = num !== null ? peerOf(num) : null
        changed = observePeer(d, peer?.publicKey)
        if (!d.pendingPublicKey) name = peer?.name || name
      } else {
        name = channels.find((x) => x.id === parsed.key)?.name || name
      }
      if (name !== d.name || changed) {
        d.name = name
        await saveDialog(d)
      }
    }
  }

  /** Личный диалог LXMF по адресу собеседника. */
  async function ensureLxmfDialog(
    self: string,
    dest: string,
    name: string | null
  ): Promise<string> {
    await ensureLoaded()
    const peer = dest.toLowerCase()
    const d = await createDialog({
      ...directFields('lxmf', self, peer, name || shortKey(peer)),
      peerKey: peer,
    })
    return d.id
  }

  /** Собеседник объявил своё имя — обновить диалог, если он есть. */
  async function syncLxmfPeer(self: string, dest: string, name: string): Promise<void> {
    const d = find(directDialogId('lxmf', self, dest))
    if (!d || d.name === name) return
    d.name = name
    await saveDialog(d)
  }

  // ─── Приём ────────────────────────────────────────────────────────────────

  const receipts = meshReceipts((d) => find(d.id) === d && useAuthStore().address === d.account)
  const processing = new Map<string, Promise<boolean | null | undefined>>()
  const incoming = meshReceive(ingest)
  async function ingest(m: Incoming): Promise<void> {
    const owner = useAuthStore().address
    if (!owner) return
    await ensureLoaded()
    if (account.value !== owner) return
    // Save new threads in the same transaction as the first packet.
    const dialog = await createDialog(
      m.kind === 'direct'
        ? {
            ...directFields(m.network, m.selfKey, m.peerKey!, m.dialogName),
            ...(m.lxmfSignature === 'unknown' ||
            (m.network === 'meshtastic' && (!m.pki || !m.peerPublicKey))
              ? {
                  id: unverifiedId(directDialogId(m.network, m.selfKey, m.peerKey!)),
                  name: shortKey(m.peerKey!),
                  unverified: true,
                }
              : {}),
            peerKey: m.peerFullKey ?? (m.network === 'meshtastic' ? m.peerKey! : null),
          }
        : m.kind === 'room'
          ? {
              ...roomFields(m.network, m.selfKey, m.peerKey!, m.dialogName),
              peerKey: m.peerFullKey ?? null,
            }
          : channelFields(m.network, m.selfKey, m.channel!),
      true
    )
    if (dialog.account !== owner || find(dialog.id) !== dialog) return
    if (!dialog.unverified && m.network === 'meshtastic' && m.kind === 'direct') {
      const changed = observePeer(dialog, m.peerPublicKey)
      if (peerBlocked(dialog)) {
        if (changed) await saveDialog(dialog)
        return
      }
    }
    const dedupKey = `${dialog.id}|${m.uniq}`
    const inflight = processing.get(dedupKey)
    if (inflight) {
      await inflight
      if (find(dialog.id) !== dialog) return
    }
    if (recentKeys.has(dedupKey) || receipts.has(dedupKey))
      return receipts.repeat(dialog, dedupKey, m.receipt)
    const record = incomingRecord(dialog, m, dedupKey)
    // Повтор ЛС (радио шлёт копию, пока нет ACK) база не примет второй раз.
    const beforeWrite = messages[dialog.id]
    const writing = receipts.store(dialog, record, m.receipt)
    processing.set(dedupKey, writing)
    const result = await writing
    if (processing.get(dedupKey) === writing) processing.delete(dedupKey)
    if (find(dialog.id) !== dialog) return
    rememberKey(dedupKey)
    if (result === false) return
    // При открытии во время записи история с диска уже может содержать пакет.
    const live = messages[dialog.id]
    if (live && (beforeWrite === live || !live.some((m) => m.id === record.id))) live.push(record)
  }

  // ─── Открытие ─────────────────────────────────────────────────────────────

  const pages = historyPages(find, messages)
  async function openDialog(id: string, opts: { routed?: boolean } = {}): Promise<void> {
    await ensureLoaded()
    const d = find(id)
    if (!d) return
    if (!messages[id]) {
      const list = await readHistory(d, receipts)
      // Параллельное открытие или смена аккаунта во время чтения.
      if (find(id) !== d || messages[id]) return
      recoverInterrupted(d, list)
      for (const m of list) rememberKey(m.dedupKey)
      messages[id] = list
    }
    if (!opts.routed || useMessengerUiStore().isChatOnScreen(id)) markRead(id)
  }

  function markRead(id: string): void {
    const d = find(id)
    if (d && d.unread > 0) {
      d.unread = 0
      void saveDialog(d)
    }
  }

  function messengerMessages(id: string): Message[] {
    return meshMessagesToMessenger(messages[id] ?? [])
  }

  // ─── Отправка ─────────────────────────────────────────────────────────────

  const { resetTransmission, ...outgoing } = meshOutbox({
    account,
    messages,
    find,
    ensureLoaded,
    openDialog,
    saveDialog,
  })
  // ─── Удаление и сброс ─────────────────────────────────────────────────────

  async function deleteDialog(id: string): Promise<void> {
    const owner = account.value
    if (!owner || find(id)?.account !== owner) return
    dialogs.value = dialogs.value.filter((d) => d.id !== id)
    pages.exhausted.delete(id)
    for (const key of recentKeys) if (key.startsWith(id + '|')) recentKeys.delete(key)
    receipts.clear(id)
    purgeRadio(owner, id)
    delete messages[id]
    await meshAPI.deleteDialog(owner, id)
  }

  /**
   * Смена аккаунта или выход. `purge` — стереть переписку аккаунта с диска
   * (выход), как мессенджер стирает расшифровки Matrix.
   */
  function reset(opts: { purge?: boolean } = {}): void {
    const previous = account.value
    account.value = null
    loading = null
    forgetMeshMedia()
    dialogs.value = []
    for (const key of Object.keys(messages)) delete messages[key]
    pages.exhausted.clear()
    receipts.clear()
    processing.clear()
    recentKeys.clear()
    resetTransmission()
    if (opts.purge && previous) {
      purgeRadio(previous)
      void meshAPI.purgeAccount(previous)
    }
  }

  async function purgeAccount(address: string): Promise<void> {
    if (account.value === address) reset()
    purgeRadio(address)
    await meshAPI.purgeAccount(address)
  }

  return {
    account,
    dialogs,
    messages,
    messengerDialogs,
    ensureLoaded,
    ensureDirectDialog,
    ensureChannelDialog,
    ensureRoomDialog,
    ensureMeshtasticDirectDialog,
    ensureMeshtasticChannelDialog,
    syncNames,
    syncMeshtasticPeers,
    async resolveKey(id: string, candidate: string, keepSaved = false): Promise<boolean> {
      const d = find(id)
      if (!d || formerOwner(d) || !(await resolvePeer(d, candidate, keepSaved)) || find(id) !== d)
        return false
      await saveDialog(d)
      return true
    },
    ...incoming,
    ...outgoing,
    async ensureRrcDialog(self: string, channel: { id: string; name: string; kind: 'public' }) {
      await ensureLoaded()
      return (await createDialog(channelFields('rrc', self, channel))).id
    },
    receiveRrc: (message: Incoming) => ingest(message),
    ensureLxmfDialog,
    syncLxmfPeer,
    openDialog,
    loadOlder: pages.loadOlder,
    hasOlder: pages.hasOlder,
    markRead,
    messengerMessages,
    async exportMessages(id: string, range: HistoryRange = {}): Promise<Message[]> {
      await ensureLoaded()
      const d = find(id)
      if (!d) throw new Error('Unknown mesh dialog')
      const all = await exportHistory(
        d,
        receipts,
        range,
        () => useAuthStore().address === d.account && find(id) === d
      )
      return meshMessagesToMessenger(all)
    },
    deleteMessage: localRemoval(messages, find, receipts, recentKeys),
    deleteDialog,
    reset,
    purgeAccount,
  }
})
