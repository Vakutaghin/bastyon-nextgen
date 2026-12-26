/**
 * «Один диалог — несколько маршрутов» (этап 8 плана mesh-сетей). У человека,
 * который поделился адресами в mesh-сетях (проверенные записи связки,
 * src/mesh/binding.ts), диалог Bastyon продолжается через mesh-сеть, когда
 * сервер чатов недоступен, — или всегда, если так выбрать в чате.
 *
 * - Маршрутов у человека до трёх: Reticulum, MeshCore, Meshtastic. Сообщение
 *   уходит первым доступным — Reticulum (сквозное шифрование), потом радио.
 * - Переписка через все его mesh-маршруты показывается в том же чате, по
 *   времени; отдельные mesh-диалоги с ним в списке прячутся, свежее и
 *   непрочитанное — в диалоге Bastyon.
 * - История через mesh хранится локально, как у всех mesh-диалогов: на
 *   другом устройстве её нет, в Matrix она не попадает.
 */

import { computed, onScopeDispose, ref, watch } from 'vue'

import type { MeshNet } from '@/mesh/binding'
import { radioThread, dialogKeyOf, directDialogId, nodeKey, parseMeshDialogId } from '@/mesh/ids'
import type { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshRoutesStore, type MeshRoute } from '@/mesh/store/mesh-routes-store'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { mergeRoutedDialogs, mergeRoutedMessages } from '@/mesh/store/messenger-mapping'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { getAddressFromMatrixId } from '../../helpers'
import type { Dialog, Message } from '../../types'
import type { useMessengerUiStore } from '../messenger-ui-store'

export interface ActiveMeshRoute {
  /** Сети, в которых у собеседника есть маршрут, по порядку предпочтения. */
  nets: MeshNet[]
  /** Сеть, через которую уйдёт сообщение, если уходит через mesh. */
  net: MeshNet | null
  /** mesh-диалог, через который уйдёт сообщение; null — ни одна сеть сейчас не готова. */
  meshId: string | null
  /** Сервер чатов на связи. */
  online: boolean
  /** Отправлять через mesh, даже когда сервер на связи. */
  forced: boolean
  /** Сообщение сейчас уйдёт через mesh. */
  viaMesh: boolean
  keyConflictId?: string
  blockedByKey?: boolean
  blocked: boolean
}

export function useMeshRoutes(ctx: {
  uiStore: ReturnType<typeof useMessengerUiStore>
  meshChat: ReturnType<typeof useMeshChatStore>
}) {
  const { uiStore, meshChat } = ctx
  const routes = useMeshRoutesStore()
  const rns = useReticulumStore()
  const meshcore = useMeshConnectionStore()
  const meshtastic = useMeshtasticConnectionStore()

  // navigator.onLine — сразу, синк Matrix узнаёт о разрыве позже.
  const browserOnline = ref(typeof navigator === 'undefined' || navigator.onLine !== false)
  if (typeof window !== 'undefined') {
    const update = (event: Event) => {
      browserOnline.value = event.type === 'online'
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    onScopeDispose(() => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    })
  }

  // PREPARED бывает из локального кеша SDK, CATCHUP - до ответа /sync.
  // Только SYNCING подтверждает, что сервер уже синхронизировал комнаты.
  const matrixOnline = computed(() => browserOnline.value && uiStore.syncState === 'SYNCING')

  /** Чаты, где пользователь выбрал «через mesh». */
  const forced = ref<Record<string, boolean>>({})

  // Радио подключилось — контакты и ключи собеседников по маршрутам на него.
  watch(
    () => [meshcore.status, meshtastic.status],
    ([mc, mt], previous) => {
      if (
        (mc === 'connected' && previous?.[0] !== 'connected') ||
        (mt === 'connected' && previous?.[1] !== 'connected')
      ) {
        routes.teachRadios()
      }
    }
  )

  function dialogOf(chatId: string): Dialog | null {
    return (
      uiStore.dialogs.find((d) => d.id === chatId) ??
      (uiStore.activeDialog?.id === chatId ? uiStore.activeDialog : null)
    )
  }

  /** Собеседник личного диалога Bastyon и его mesh-маршруты. */
  function routeOf(
    chatId: string | null,
    known?: Dialog
  ): { dialog: Dialog; routes: MeshRoute[] } | null {
    if (!chatId || chatId.startsWith('mesh:')) return null
    const dialog = known ?? dialogOf(chatId)
    const partnerId = dialog?.partner.id
    if (!dialog || dialog.group || !partnerId?.startsWith('@')) return null
    const list = routes.routesFor(getAddressFromMatrixId(partnerId)).filter((r) => !r.conflict)
    return list.length > 0 ? { dialog, routes: list } : null
  }

  /** mesh-диалог маршрута на сейчас подключённой сети; null — сети нет. */
  function liveMeshId(route: MeshRoute): string | null {
    const { net, dest } = route.binding
    if (net === 'lxmf') return rns.address ? directDialogId('lxmf', rns.address, dest) : null
    if (net === 'meshcore') {
      const self = meshcore.self?.publicKey
      return self ? radioThread(directDialogId('meshcore', self, dest), route.contact) : null
    }
    const self = meshtastic.self?.nodeNum
    return self !== undefined
      ? radioThread(directDialogId('meshtastic', nodeKey(self), dest), route.contact)
      : null
  }

  /**
   * Все mesh-диалоги с человеком по его маршрутам — с любым своим узлом
   * (радио сегодня одно, вчера другое), в том числе отключённым сейчас.
   */
  function historyIds(list: MeshRoute[]): string[] {
    return meshChat.dialogs
      .filter((d) => {
        const p = parseMeshDialogId(d.id)
        if (!p || p.kind !== 'direct' || d.unverified) return false
        return list.some(({ binding: b, contact }) => {
          if (p.network !== b.net || p.key !== dialogKeyOf(b.net, b.dest)) return false
          if (b.net === 'lxmf') return true
          return (
            d.id === radioThread(directDialogId(b.net, p.selfKey, b.dest), contact) &&
            d.peerKey === b.dest &&
            (b.net !== 'meshtastic' || d.peerPublicKey === b.key)
          )
        })
      })
      .map((d) => d.id)
  }

  /** Завести mesh-диалоги маршрутов на подключённых сетях (они скрыты в списке). */
  async function ensureDialogs(chatId: string): Promise<void> {
    const r = routeOf(chatId)
    if (!r) return
    const name = r.dialog.partner.name || null
    for (const route of r.routes) {
      const { net, dest, key } = route.binding
      if (net === 'lxmf' && rns.address) {
        await meshChat.ensureLxmfDialog(rns.address, dest, name)
      } else if (net === 'meshcore' && meshcore.self && meshcore.session) {
        const contact = meshcore.session.contacts.get(dest)
        if (contact) await meshChat.ensureDirectDialog(meshcore.self.publicKey, contact)
      } else if (net === 'meshtastic' && meshtastic.self) {
        await meshChat.ensureMeshtasticDirectDialog(meshtastic.self.nodeNum, {
          num: parseInt(dest, 16) >>> 0,
          name: name ?? dest,
          publicKey: key,
        })
      }
    }
  }

  /** Открыть историю маршрутов в чате Bastyon (переписка с ним — в этой ленте). */
  async function openRouted(chatId: string): Promise<void> {
    const r = routeOf(chatId)
    if (!r) return
    await meshChat.ensureLoaded()
    if (uiStore.activeChatId !== chatId) return
    await ensureDialogs(chatId)
    if (uiStore.activeChatId !== chatId) return
    const current = routeOf(chatId)
    if (!current) return
    const ids = historyIds(current.routes)
    for (const id of ids) uiStore.setChatAlias(id, chatId)
    await Promise.all(ids.map((id) => meshChat.openDialog(id, { routed: true })))
  }

  // Радио может подключиться уже после открытия чата. В MeshCore добавление
  // контакта из привязки завершается позже установки связи с радио.
  watch(
    () => {
      const r = routeOf(uiStore.activeChatId)
      if (!r) return ''
      return JSON.stringify([
        r.dialog.id,
        ...r.routes.map((route) => [
          route.binding.net,
          route.binding.dest,
          liveMeshId(route),
          route.binding.net === 'meshcore' &&
            meshcore.contacts?.some((c) => c.publicKey === route.binding.dest),
        ]),
      ])
    },
    (key) => {
      if (uiStore.activeChatId) uiStore.clearChatAliases(uiStore.activeChatId)
      if (key && uiStore.activeChatId) void openRouted(uiStore.activeChatId)
    }
  )

  function markRoutedRead(chatId: string) {
    const r = routeOf(chatId)
    if (!r || !uiStore.isChatOnScreen(chatId)) return
    for (const id of historyIds(r.routes)) meshChat.markRead(id)
  }

  function state(chatId: string | null): ActiveMeshRoute | null {
    const r = routeOf(chatId)
    if (!chatId) return null
    if (!r) {
      const d = dialogOf(chatId)
      const contact =
        d && !d.group && d.partner.id.startsWith('@') ? getAddressFromMatrixId(d.partner.id) : null
      const removed =
        contact &&
        !matrixOnline.value &&
        (routes.routesFor(contact).some((r) => r.conflict) ||
          routes.changesFor(contact).some((c) => c.kind === 'received' || c.kind === 'forgotten'))
      if (!forced.value[chatId] && !removed) return null
      return {
        blocked: true,
        nets: [],
        net: null,
        meshId: null,
        online: matrixOnline.value,
        forced: !!forced.value[chatId],
        viaMesh: false,
      }
    }
    const isForced = !!forced.value[chatId]
    const ready = r.routes.find((route) => {
      const id = liveMeshId(route)
      return !!id && meshChat.canSend(id)
    })
    const meshId = ready ? liveMeshId(ready) : null
    const radio = r.routes.find((route) => route.binding.net === 'meshtastic')
    const radioId = radio && liveMeshId(radio)
    const keyConflictId =
      radioId && meshChat.dialogs.some((d) => d.id === radioId && d.pendingPublicKey)
        ? radioId
        : undefined
    const blocked = !meshId && (!matrixOnline.value || isForced)
    return {
      keyConflictId,
      blockedByKey: !!keyConflictId && blocked,
      blocked,
      nets: r.routes.map((route) => route.binding.net),
      net: ready?.binding.net ?? null,
      meshId,
      online: matrixOnline.value,
      forced: isForced,
      viaMesh: !!meshId && (isForced || !matrixOnline.value),
    }
  }

  const active = computed(() => state(uiStore.activeChatId))

  // Фиксируем выбор до первого await. Возврат Matrix во время подготовки
  // радио не должен перенаправить уже набранный текст на сервер.
  async function sendRoute(chatId: string) {
    const before = state(chatId)
    if (!before || (before.online && !before.forced)) return { kind: 'matrix' } as const
    await ensureDialogs(chatId)
    const after = state(chatId)
    if (!after?.meshId || (before.meshId && before.meshId !== after.meshId)) {
      return { kind: 'blocked', conflict: !!after?.keyConflictId } as const
    }
    return { kind: 'mesh', id: after.meshId } as const
  }

  function toggleForced(chatId: string): void {
    forced.value = { ...forced.value, [chatId]: !forced.value[chatId] }
  }

  function messagesOf(chatId: string, matrix: Message[]): Message[] {
    const r = routeOf(chatId)
    if (!r) return matrix
    const mesh = historyIds(r.routes).flatMap((id) => meshChat.messengerMessages(id))
    return mergeRoutedMessages(matrix, mesh, {
      id: r.dialog.partner.id,
      name: r.dialog.partner.name,
    })
  }

  function dialogsOf(matrix: Dialog[], mesh: Dialog[]): Dialog[] {
    return mergeRoutedDialogs(matrix, mesh, (d) => {
      const r = routeOf(d.id, d)
      return r ? historyIds(r.routes) : []
    })
  }

  /**
   * Сервер чатов недоступен, а у чата есть маршрут: история Matrix не
   * загрузится, пока не вернётся связь, — ждать её незачем.
   */
  function offlineRouted(chatId: string | null): boolean {
    return !matrixOnline.value && !!routeOf(chatId)
  }

  return {
    matrixOnline,
    active,
    routeOf,
    state,
    markRoutedRead,
    reset: () => {
      forced.value = {}
    },
    sendRoute,
    toggleForced,
    async exportRouted(
      chatId: string,
      matrix: Message[],
      range?: import('@/mesh/store/mesh-history').HistoryRange
    ): Promise<Message[]> {
      const r = routeOf(chatId)
      if (!r) return matrix
      const mesh = await Promise.all(
        historyIds(r.routes).map((id) => meshChat.exportMessages(id, range))
      )
      return mergeRoutedMessages(matrix, mesh.flat(), {
        id: r.dialog.partner.id,
        name: r.dialog.partner.name,
      })
    },
    messagesOf,
    dialogsOf,
    historyFor(id: string) {
      const r = routeOf(id)
      return r ? historyIds(r.routes) : []
    },
    offlineRouted,
  }
}
