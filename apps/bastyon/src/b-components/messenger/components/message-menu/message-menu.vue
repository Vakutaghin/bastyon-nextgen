<template>
  <UiPortal>
    <Transition name="ui-pop" appear>
      <SC_MessageMenu
        :ref="setPanel"
        class="message-actions-popover"
        data-testid="message-menu"
        @contextmenu.prevent
      >
        <SC_MenuReactions
          v-if="canReact"
          role="group"
          data-testid="message-menu-reactions"
          :aria-label="t('messenger.reaction')"
        >
          <SC_MenuReaction
            v-for="emoji in QUICK_REACTION_EMOJIS"
            :key="emoji"
            type="button"
            :class="{ mine: myReactions.has(emoji) }"
            :aria-pressed="myReactions.has(emoji)"
            @click="react(emoji)"
          >
            {{ emoji }}
          </SC_MenuReaction>
        </SC_MenuReactions>
        <Menu
          v-if="items.length"
          :items="items"
          :aria-label="t('messenger.menuLabel')"
          tabindex="-1"
          @click="onChoose"
        />
      </SC_MessageMenu>
    </Transition>
  </UiPortal>
</template>

<script setup lang="ts">
/**
 * Меню сообщения — одно на ленту. Открывают его «⋯», правая кнопка мыши и
 * долгое нажатие пальцем (message-list): реакции, «Ответить», «Копировать»,
 * «Скачать», «Выбрать», «Удалить».
 *
 * Слой, Esc, «Назад» Android и нажатие мимо — стек слоёв (ui-core), как у
 * остальных меню. Меню из точки (правая кнопка) стоит у невидимой метки в
 * ленте: прокрутили ленту — оно едет вместе с сообщением.
 */
import { computed, h, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Menu from '@/components/menu'
import { MENU_HOST, firstMenuItem } from '@/components/menu/menu'
import type { MenuClickInfo, MenuItem } from '@/components/menu/types'
import Modal from '@/components/modal'
import UiPortal from '@/components/ui-core/ui-portal.vue'
import { useElementRef } from '@/services/layers/trigger'
import { useFloatingPanel } from '@/services/layers/use-floating-panel'
import type { DismissReason } from '@/services/layer-stack'
import {
  ShareAltOutlined,
  CheckCircleOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  LinkIcon,
  RollbackOutlined,
} from '@/components/icons'
import { appToast } from '@/services/toast/app-toast'
import { copyText } from '@/helpers/common/clipboard'
import { downloadMedia } from '@/helpers/common/download-media'
import { canReactOnRoute } from '@/features/messenger/room/route-capabilities'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { isMeshTransport, type Message } from '@/features/messenger/types'
import { useMessengerStore } from '@/features/messenger/store'
import { QUICK_REACTION_EMOJIS } from '@/features/messenger/store/consts'
import { chatUserName } from '@/features/messenger/helpers'
import { canReplyTo, isServerMessage } from '@/features/messenger/lib/message-selection'
import { messageText } from '@/features/messenger/lib/message-copy'
import { prepareChatShare } from '@/features/messenger/lib/share-messages'
import { isAttachment } from '@/features/messenger/lib/chat-export'
import { useShareToChatStore } from '@/stores/share-to-chat-store'
import { firstMessageLink } from '@/features/messenger/room/message-links'
import type { MessageMenuRequest } from './types'
import { SC_MenuReaction, SC_MenuReactions, SC_MessageMenu } from './styled'

const props = defineProps<{
  /** Сообщение из ленты: меняется вместе с ней (реакции, правка). */
  message: Message
  request: MessageMenuRequest
  /** Лента умеет выделять: есть «Выбрать». */
  selectable?: boolean
}>()

const emit = defineEmits<{
  close: []
  reply: [message: Message]
  select: [message: Message]
}>()

const { t } = useI18n()
const store = useMessengerStore()

const message = computed<Message>(() => props.message)
const isMine = computed<boolean>(
  () => message.value.senderId === 'me' || message.value.senderId === store.currentUser.id
)
const isMesh = computed<boolean>(() => isMeshTransport(message.value.transport))

// --- Возле чего стоит меню ---

/**
 * Метка точки нажатия. В ленте — `position: absolute` (лента — её отсчёт),
 * так метка прокручивается вместе с сообщениями, а слой меню считается от
 * ленты: над полноэкранным мессенджером.
 */
function pointMarker(): HTMLElement {
  const anchor = props.request.anchor
  if (anchor instanceof HTMLElement) return anchor
  const host = props.request.container ?? null
  const el = document.createElement('span')
  el.className = 'message-menu-point'
  el.setAttribute('aria-hidden', 'true')
  el.style.position = host ? 'absolute' : 'fixed'
  el.style.width = '0'
  el.style.height = '0'
  el.style.pointerEvents = 'none'
  let x = anchor.x
  let y = anchor.y
  if (host) {
    const r = host.getBoundingClientRect()
    x = x - r.left - host.clientLeft + host.scrollLeft
    y = y - r.top - host.clientTop + host.scrollTop
  }
  el.style.left = `${Math.round(x)}px`
  el.style.top = `${Math.round(y)}px`
  ;(host ?? document.body).append(el)
  return el
}

const anchorEl = pointMarker()
const fromPoint = anchorEl !== props.request.anchor
/** У кого был фокус до меню: туда он и вернётся. */
const focusBefore = document.activeElement instanceof HTMLElement ? document.activeElement : null

const { el: panelEl, setRef: setPanel } = useElementRef()

const open = ref(true)
useFloatingPanel({
  open,
  kind: 'dropdown',
  trigger: () => anchorEl,
  panel: () => panelEl.value,
  floating: () => ({
    placement: props.request.placement ?? (fromPoint ? 'bottomLeft' : 'topRight'),
    offset: fromPoint ? 2 : 4,
  }),
  onDismiss,
})

function close(): void {
  open.value = false
  emit('close')
}

function onDismiss(reason: DismissReason): void {
  close()
  if (reason === 'escape') restoreFocus(true)
}

provide(MENU_HOST, { close })

/** Вернуть фокус туда, где он был: на «⋯» или в поле ввода. */
function restoreFocus(always = false): void {
  const active = document.activeElement
  const inMenu = !!active && !!panelEl.value?.contains(active)
  if (!always && !inMenu && active !== document.body) return
  const target = focusBefore?.isConnected
    ? focusBefore
    : anchorEl instanceof HTMLElement && !fromPoint
      ? anchorEl
      : null
  target?.focus({ preventScroll: true })
}

/** Фокус в меню, когда floating-ui его поставил (до расчёта оно скрыто). */
function focusMenu(frames = 10): void {
  const el = panelEl.value
  if (!el || !open.value) return
  if (el.style.visibility === 'hidden' && frames > 0) {
    requestAnimationFrame(() => focusMenu(frames - 1))
    return
  }
  const list = el.querySelector<HTMLElement>('.ui-menu')
  const target = props.request.keyboard ? firstMenuItem(el) : list
  ;(target ?? list ?? el).focus({ preventScroll: true })
}

onMounted(() => {
  // Пальцем — фокус не трогаем: на телефоне иначе прячется клавиатура.
  if (!props.request.touch) focusMenu()
})

onBeforeUnmount(() => {
  restoreFocus()
  if (fromPoint) anchorEl.remove()
})

// --- Реакции ---

const canReact = computed<boolean>(() => {
  if (isMine.value) return false
  return canReactOnRoute(store.activeMeshRoute, store.activeChatId, message.value)
})

const myReactions = computed<Set<string>>(
  () => new Set((message.value.reactions ?? []).filter((r) => r.my).map((r) => r.key))
)

function react(key: string): void {
  const m = message.value
  close()
  if (!canReact.value || !m.chatId || myReactions.value.has(key)) return
  if (isMesh.value) void useMeshChatStore().react(m.chatId, m.id, key)
  else store.sendReaction(m.chatId, m.id, key)
}

// --- Пункты ---

const text = computed<string | null>(() =>
  messageText(message.value, (address) => store.userProfiles[address]?.name)
)
const link = computed<string | null>(
  () => props.request.link ?? (text.value ? firstMessageLink(message.value.text ?? '') : null)
)
const selectedText = computed<string>(() => props.request.selectedText?.trim() ?? '')

/**
 * Удалить у всех: своё, а чужое — если права в комнате позволяют (в личном
 * чате у обоих есть, в группе — у админов и модераторов).
 */
const canDelete = computed<boolean>(() => {
  if (isMesh.value) return true
  if (!isServerMessage(message.value)) return false
  return isMine.value || store.canDeleteOthers(message.value.chatId)
})

/** «Скачать» у голосового и видео: у них, в отличие от файла и картинки, своей кнопки нет. */
const canSaveMedia = computed<boolean>(
  () =>
    (message.value.type === 'audio' || message.value.type === 'video') &&
    !!message.value.url &&
    !isMesh.value
)

const items = computed<MenuItem[]>(() => {
  const out: MenuItem[] = []
  if (canReplyTo(message.value)) {
    out.push({ key: 'reply', label: t('messenger.reply'), icon: () => h(RollbackOutlined) })
  }
  if (selectedText.value && selectedText.value !== text.value?.trim()) {
    out.push({
      key: 'copy-selection',
      label: t('messenger.copySelection'),
      icon: () => h(CopyOutlined),
    })
  }
  if (text.value) {
    out.push({ key: 'copy-text', label: t('messenger.copyText'), icon: () => h(CopyOutlined) })
  }
  if (link.value) {
    out.push({ key: 'copy-link', label: t('messenger.copyLink'), icon: () => h(LinkIcon) })
  }
  if (!message.value.deleted && (text.value || isAttachment(message.value))) {
    out.push({ key: 'share', label: t('postCard.shareVia'), icon: () => h(ShareAltOutlined) })
  }
  if (canSaveMedia.value) {
    out.push({ key: 'save', label: t('messenger.saveMedia'), icon: () => h(DownloadOutlined) })
  }
  if (props.selectable) {
    out.push({ key: 'select', label: t('messenger.select'), icon: () => h(CheckCircleOutlined) })
  }
  if (canDelete.value) {
    if (out.length) out.push({ type: 'divider' })
    out.push({
      key: 'delete',
      label: t(isMesh.value ? 'mesh.removeLocal' : 'messenger.deleteMessage'),
      icon: () => h(DeleteOutlined),
      danger: true,
    })
  }
  return out
})

function onChoose({ key }: MenuClickInfo): void {
  const m = message.value
  switch (key) {
    case 'reply':
      emit('reply', m)
      break
    case 'copy-selection':
      void copy(selectedText.value)
      break
    case 'copy-text':
      void copy(text.value ?? '')
      break
    case 'copy-link':
      void copy(link.value ?? '', link.value ?? undefined)
      break
    case 'share': {
      const picker = useShareToChatStore()
      const owner = store.currentUser.id
      void prepareChatShare([m], text.value || '', store.attachmentBlob)
        .then((target) => {
          if (owner === store.currentUser.id) picker.open(target)
        })
        .catch(() => appToast.error({ message: t('postCard.shareFailed') }))
      break
    }
    case 'save':
      void saveMedia(m)
      break
    case 'select':
      emit('select', m)
      break
    case 'delete':
      confirmDelete(m)
      break
  }
}

async function copy(value: string, description?: string): Promise<void> {
  if (!value) return
  if (await copyText(value))
    appToast.success({ message: t('messenger.selection.copied'), description })
  else appToast.error({ message: t('messenger.selection.copyFailed') })
}

function mediaFileName(m: Message): string {
  const d = new Date(m.timestamp || Date.now())
  const pad = (n: number): string => String(n).padStart(2, '0')
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`
  return `${m.type === 'audio' ? 'voice' : 'video'}-${stamp}`
}

/** Расшифровать и сохранить: диалог «Сохранить» на компьютере, «Загрузки» на Android. */
async function saveMedia(m: Message): Promise<void> {
  try {
    const raw = m.url ?? ''
    const url = /^(blob|data):/.test(raw)
      ? raw
      : await store.fetchAndDecryptMedia(m, m.info?.mimetype)
    const result = url ? await downloadMedia(url, mediaFileName(m)) : 'failed'
    if (result === 'failed') appToast.error({ message: t('messenger.saveMediaFailed') })
  } catch {
    appToast.error({ message: t('messenger.saveMediaFailed') })
  }
}

function senderName(m: Message): string {
  if (isMesh.value) return m.senderName || t('mesh.chat.unknownSender')
  return chatUserName(m.senderId, store.userProfiles, m.senderName)
}

function confirmDelete(m: Message): void {
  const chatId = m.chatId
  if (!chatId) return
  // Сообщения нет на сервере — удаляется с устройства; чужое — у всех, с именем автора.
  const local = isMeshTransport(m.transport)
  const content = local
    ? t('mesh.removeNotice')
    : m.localOnly
      ? t('messenger.archive.deleteLocalOnly')
      : isMine.value
        ? t('messenger.deleteConfirmText')
        : t('messenger.deleteOthersConfirmText', { name: senderName(m) })
  Modal.confirm({
    title: t('messenger.deleteConfirmTitle'),
    content,
    okText: t(local ? 'mesh.removeLocal' : 'messenger.deleteMessage'),
    danger: true,
    cancelText: t('messenger.cancel'),
    centered: true,
    onOk: async () => {
      try {
        if (local) await useMeshChatStore().deleteMessage(chatId, m.id)
        else await store.deleteMessage(chatId, m.id)
      } catch {
        if (local) appToast.error({ message: t('messenger.selection.deleteFailed', { n: 1 }, 1) })
      }
    },
  })
}
</script>
