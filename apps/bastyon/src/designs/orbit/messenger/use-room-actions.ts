import { computed, ref, watch, nextTick, type Ref, onScopeDispose } from 'vue'
import { useShareToChatStore } from '@/stores/share-to-chat-store'
import { isAttachment } from '@/features/messenger/lib/chat-export'
import { prepareChatShare } from '@/features/messenger/lib/share-messages'
import { useAuthStore } from '@/blockchain'
import { canReactOnRoute } from '@/features/messenger/room/route-capabilities'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useI18n } from 'vue-i18n'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessageSelection } from '@/features/messenger/room/use-message-selection'
import { useSelectGestures } from '@/features/messenger/room/use-select-gestures'
import { useSwipeReply } from '@/features/messenger/room/use-swipe-reply'
import {
  canDeleteAll,
  canEditText,
  canReplyTo,
  selectionText,
} from '@/features/messenger/lib/message-selection'
import { messageCopyBody, messageText } from '@/features/messenger/lib/message-copy'
import { firstMessageLink, shareableLink } from '@/features/messenger/room/message-links'
import { chatUserName } from '@/features/messenger/helpers'
import { isMeshTransport, type Message } from '@/features/messenger/types'
import { copyText } from '@/helpers/common/clipboard'
import { formatDateTimeNumeric } from '@/helpers/common/date-formatter'
import { appToast } from '@/services/toast/app-toast'

export function useRoomActions(
  room: string,
  viewport: Readonly<Ref<HTMLElement | null>>,
  focus: () => void,
  allowed: Ref<boolean>,
  replyId: Ref<string>
) {
  const store = useMessengerStore()
  const { t } = useI18n()
  const selection = useMessageSelection()
  const live = computed(() =>
    store.activeMessages.filter(
      (m) =>
        !m.deleted &&
        (m.chatId === room || (store.activeChatId === room && isMeshTransport(m.transport)))
    )
  )
  const order = computed(() => live.value.map((m) => m.id))
  const find = (id: string) => live.value.find((m) => m.id === id)
  const selected = computed(() => live.value.filter((m) => selection.has(m.id)))
  const mine = (m: Message) => m.senderId === 'me' || m.senderId === store.currentUser.id
  const localMesh = (list: Message[]) => list.length === 1 && isMeshTransport(list[0]?.transport)
  const canRemove = (list: Message[]) =>
    localMesh(list) || canDeleteAll(list, mine, store.canDeleteOthers)
  const author = (m: Message) =>
    mine(m)
      ? store.currentUser.name || t('messenger.you')
      : chatUserName(m.senderId, store.userProfiles, m.senderName)
  const nameOf = (address: string) => store.userProfiles[address]?.name
  const body = (m: Message) =>
    messageCopyBody(
      m,
      {
        undecryptable: t('messenger.history.undecryptable'),
        image: t('messenger.notifyImage'),
        audio: t('messenger.notifyAudio'),
        video: t('messenger.notifyVideo'),
        file: t('messenger.notifyFile'),
      },
      nameOf
    )
  const menuId = ref('')
  const link = ref('')
  const snippet = ref('')
  const current = computed(() => find(menuId.value))
  const menu = computed({
    get: () => !!current.value,
    set: () => {
      menuId.value = ''
    },
  })
  function open(id: string, target?: Element | null) {
    const m = find(id)
    if (!m) return
    const href = target?.closest('a[href]')?.getAttribute('href')
    link.value =
      (href ? shareableLink(href) : messageText(m, nameOf) && firstMessageLink(m.text)) || ''
    const sel = window.getSelection()
    snippet.value =
      sel?.anchorNode && target?.closest('[data-event]')?.contains(sel.anchorNode)
        ? sel.toString().trim()
        : ''
    menuId.value = id
  }

  const reply = computed(() => find(replyId.value))
  function respond(m?: Message) {
    if (!allowed.value || !m || !canReplyTo(m) || !find(m.id)) return
    menu.value = false
    selection.clear()
    replyId.value = m.id
    void nextTick(focus)
  }
  const gestures = useSelectGestures({
    list: () => viewport.value,
    selection: () => selection,
    order: () => order.value,
    menu: (id, at) => open(id, at.target),
  })
  const swipe = useSwipeReply({
    list: () => viewport.value,
    disabled: () => selection.active || !allowed.value,
    reply: (id) => respond(find(id)),
  })
  function pointer(e: PointerEvent) {
    swipe.onPointerDown(e)
    gestures.onPointerDown(e)
  }
  function click(e: MouseEvent) {
    swipe.onClickCapture(e)
    if (!e.defaultPrevented) gestures.onClickCapture(e)
  }
  watch(order, (ids) => {
    selection.retain(new Set(ids))
    if (!reply.value) replyId.value = ''
    if (!current.value) menuId.value = ''
  })
  async function copy(list: Message[], value?: string) {
    const text =
      value ||
      selectionText(list, { name: author, time: (m) => formatDateTimeNumeric(m.timestamp), body })
    if (text && (await copyText(text))) {
      selection.clear()
      menu.value = false
      appToast.success({ message: t('messenger.selection.copied') })
    } else appToast.error({ message: t('messenger.selection.copyFailed') })
  }
  const preparing = ref(false)
  const picker = useShareToChatStore()
  const auth = useAuthStore()
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })
  async function share(list: Message[]) {
    if (!list.length || preparing.value) return
    const epoch = auth.accountEpoch
    const text = selectionText(
      list.filter((m) => !isAttachment(m)),
      { name: author, time: (m) => formatDateTimeNumeric(m.timestamp), body }
    )
    preparing.value = true
    try {
      const target = await prepareChatShare(list, text, store.attachmentBlob)
      if (
        disposed ||
        epoch !== auth.accountEpoch ||
        store.activeChatId !== room ||
        list.some((m) => !find(m.id))
      )
        return
      menu.value = false
      selection.clear()
      picker.open(target)
    } catch {
      if (!disposed) appToast.error({ message: t('postCard.shareFailed') })
    } finally {
      preparing.value = false
    }
  }
  const editing = ref('')
  const editText = ref('')
  const saving = ref(false)
  const editable = (m: Message) => allowed.value && canEditText(m, store.currentUser.id)
  function edit(m: Message) {
    if (!editable(m)) return
    menu.value = false
    editing.value = m.id
    editText.value = m.text
  }
  async function save() {
    const m = find(editing.value)
    if (!m || !editable(m) || !editText.value.trim() || saving.value) return
    saving.value = true
    try {
      await store.editMessage(room, m.id, editText.value)
      editing.value = ''
    } catch {
      appToast.error({ message: t('messenger.notSent') })
    } finally {
      saving.value = false
    }
  }
  const deleting = ref<string[]>([])
  const discard = ref(false)
  const removing = ref(false)
  const pending = computed(() => live.value.filter((m) => deleting.value.includes(m.id)))
  function requestDelete(list: Message[], local = false) {
    if (!list.length) return
    discard.value = local
    deleting.value = list.map((m) => m.id)
    menu.value = false
  }
  const reason = computed(() => {
    const [m] = pending.value
    if (!m) return ''
    if (localMesh(pending.value)) return t('mesh.removeNotice')
    if (discard.value) return t('messenger.discardUnsentText')
    if (pending.value.length > 1) return t('messenger.selection.deleteText')
    if (m.localOnly) return t('messenger.archive.deleteLocalOnly')
    return mine(m)
      ? t('messenger.deleteConfirmText')
      : t('messenger.deleteOthersConfirmText', { name: author(m) })
  })
  async function remove() {
    if (removing.value) return
    const list = pending.value
    removing.value = true
    let failed = 0
    try {
      for (const m of list) {
        if (store.activeChatId !== room) break
        if (!find(m.id)) continue
        try {
          if (discard.value && m.status === 'failed' && mine(m) && !isMeshTransport(m.transport))
            await store.discardMessage(room, m.id)
          else if (isMeshTransport(m.transport) && list.length === 1)
            await useMeshChatStore().deleteMessage(m.chatId, m.id)
          else if (!discard.value && !isMeshTransport(m.transport) && canRemove([m]))
            await store.deleteMessage(room, m.id)
          else failed++
        } catch {
          failed++
        }
      }
      if (failed)
        appToast.error({ message: t('messenger.selection.deleteFailed', { n: failed }, failed) })
      else selection.clear()
    } finally {
      removing.value = false
      deleting.value = []
    }
  }
  const canReact = (m: Message) =>
    allowed.value && !mine(m) && canReactOnRoute(store.activeMeshRoute, store.activeChatId, m)
  function react(m: Message, key: string) {
    if (!canReact(m) || !find(m.id) || m.reactions?.some((r) => r.key === key && r.my)) return
    menu.value = false
    if (isMeshTransport(m.transport)) void useMeshChatStore().react(m.chatId, m.id, key)
    else void store.sendReaction(room, m.id, key)
  }
  function select(m: Message) {
    menu.value = false
    selection.toggle(m.id)
  }
  function back() {
    if (selection.active) {
      selection.clear()
      return true
    }
    if (reply.value) {
      replyId.value = ''
      return true
    }
    return false
  }
  return {
    selection,
    share,
    preparing,
    selected,
    localMesh,
    canRemove,
    canReact,
    editable,
    respond,
    reply,
    replyId,
    open,
    pointer,
    click,
    gestures,
    menu,
    current,
    link,
    snippet,
    edit,
    editing,
    editText,
    save,
    saving,
    react,
    copy,
    select,
    requestDelete,
    reason,
    remove,
    pending,
    removing,
    deleting,
    author,
    body,
    back,
  }
}
