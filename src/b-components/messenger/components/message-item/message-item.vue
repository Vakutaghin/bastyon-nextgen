<template>
  <SC_MessageRow :class="[isMine ? 'mine' : 'others', { selecting, selected }]">
    <!-- Режим выделения (как в Telegram): кружок слева у каждого сообщения.
         Щелчок по нему, как и по строке, ловит лента (use-select-gestures). -->
    <SC_SelectCheck
      v-if="selecting"
      type="button"
      role="checkbox"
      data-testid="select-check"
      :class="{ on: selected, mine: isMine }"
      :aria-checked="selected"
      :aria-label="t('messenger.selection.toggle')"
    >
      <CheckOutlined v-if="selected" />
    </SC_SelectCheck>
    <SC_AvatarSlot v-if="!isMine">
      <!-- Аватар ведёт в профиль отправителя — в группе по-другому к нему не попасть. -->
      <ProfileLink v-if="showAvatar" :address="isMesh ? null : senderAddress" :name="displayName">
        <Avatar
          :src="displayAvatar"
          :alt="displayName"
          :fallback-text="displayName"
          :size="32"
          shape="circle"
        />
      </ProfileLink>
    </SC_AvatarSlot>

    <SC_MessageItem data-menu-anchor :class="[isMine ? 'mine' : 'others', { found, flash }]">
      <SC_MessageMeta v-if="showName && !isMine">
        <span>{{ displayName }}</span>
      </SC_MessageMeta>

      <!-- Цитата ведёт к исходному сообщению, как в Telegram (кроме удалённого). -->
      <SC_ReplyQuote
        v-if="repliedPreview"
        data-testid="reply-quote"
        :class="{ link: quoteOpens }"
        :role="quoteOpens ? 'button' : undefined"
        :tabindex="quoteOpens ? 0 : undefined"
        :title="quoteOpens ? t('messenger.jump.original') : undefined"
        @click="openReply"
        @keydown.enter.prevent="openReply"
        @keydown.space.prevent="openReply"
      >
        <SC_ReplyQuoteName>{{ repliedPreview.name }}</SC_ReplyQuoteName>
        <SC_ReplyQuoteText>{{ repliedPreview.text }}</SC_ReplyQuoteText>
      </SC_ReplyQuote>

      <!-- Не расшифровалось: вместо служебной строки «*** Encrypted Message ***». -->
      <div v-if="undecryptable" class="message-text">
        <SC_UndecryptableNote data-testid="undecryptable">
          🔒 {{ t('messenger.history.undecryptable') }}
        </SC_UndecryptableNote>
      </div>

      <div v-else-if="message.type === 'audio'" class="message-audio">
        <AudioMessage :message="message" :compact="isCompact" />
        <SC_AudioUrlMissing v-if="!message.url">{{ t('messenger.audioNoUrl') }}</SC_AudioUrlMissing>
      </div>

      <div v-else-if="message.type === 'image'" class="message-image">
        <ImageMessage :message="message" />
      </div>

      <div v-else-if="message.type === 'video'" class="message-video">
        <VideoMessage :message="message" />
      </div>

      <div v-else-if="message.type === 'file'" class="message-file">
        <FileMessage :message="message" />
      </div>

      <div v-else-if="message.type === 'transaction'" class="message-transaction">
        <TransactionMessage :message="message" />
      </div>

      <!-- Сведения о приложении для поддержки: окошко с JSON и копированием.
           Узнаётся по тексту при первой же отрисовке — длинный текст не мелькает. -->
      <div v-else-if="supportReport" class="message-report">
        <SupportReportBox
          :body="supportReport.body"
          :part="supportReport.part"
          :total="supportReport.total"
        />
      </div>

      <div v-else class="message-text">
        <div class="message-inline">
          <template v-for="(seg, idx) in messageSegments" :key="idx">
            <span v-if="seg.kind === 'text'">{{ seg.text }}</span>
            <a
              v-else-if="seg.kind === 'link'"
              class="message-url"
              :href="seg.url"
              target="_blank"
              rel="noopener noreferrer"
              >{{ seg.url }}</a
            >
            <MentionLink v-else :address="seg.address" :name="seg.name" />
          </template>
        </div>
        <SC_MeshRouteButton v-if="lxmfAddress" type="button" @click.stop="writeViaReticulum">
          📡 {{ t('mesh.share.write') }}
        </SC_MeshRouteButton>
        <!-- Запись связки с Reticulum: маршрут в этот же чат. -->
        <SC_MeshBindingNote v-if="meshBinding">
          {{ isMine ? t('mesh.route.bindingMine') : t('mesh.route.bindingTheirs') }}
        </SC_MeshBindingNote>
        <SC_MeshRouteButton v-if="canShareBack" type="button" @click.stop="shareBack">
          📡 {{ t('mesh.route.shareBack') }}
        </SC_MeshRouteButton>
        <LinkPreviewList :key="message.id" :items="previewItems" v-slot="{ item: { preview } }">
          <div v-if="preview" class="message-preview">
            <PostEmbed v-if="preview.kind === 'post'" :target="preview.target" />
            <EntityEmbed v-else-if="preview.kind === 'entity'" :target="preview.target" />
            <IpfsFileMessage
              v-else-if="preview.kind === 'ipfs'"
              :link="preview.file"
              :mine="isMine"
            />
            <IpfsNameMessage
              v-else-if="preview.kind === 'ipns'"
              :name="preview.name"
              :mine="isMine"
            />
            <LinkPreview v-else-if="preview.kind === 'external'" :url="preview.url" />
          </div>
        </LinkPreviewList>
      </div>

      <!-- Не ушло в сеть: текст остаётся на экране с кнопкой повтора (S35). -->
      <SC_SendFailed v-if="message.status === 'failed'">
        <span>{{ t('messenger.notSent') }}</span>
        <SC_RetryButton type="button" data-testid="retry-send" @click.stop="onRetry">
          {{ t('messenger.retrySend') }}
        </SC_RetryButton>
        <!-- На сервере его нет: удаляется только с этого устройства. -->
        <SC_RetryButton
          v-if="!isMesh"
          type="button"
          data-testid="discard-unsent"
          @click.stop="onDiscard"
        >
          {{ t('messenger.deleteMessage') }}
        </SC_RetryButton>
      </SC_SendFailed>

      <SC_MessageTime>
        <span v-if="viaMesh" :title="viaMesh">📡</span>
        <SC_EditedMark v-if="message.editedAt" data-testid="edited-mark" :title="editedTitle">{{
          t('messenger.edited')
        }}</SC_EditedMark>
        <!-- Коротко: сегодня — «14:30», раньше — с датой; полная дата — в подсказке. -->
        <time :datetime="timeIso" :title="formatTime(message.timestamp)">{{ timeShort }}</time>
        <!-- Сервер это сообщение уже стёр: оно есть только в копии на устройстве. -->
        <SC_LocalOnlyMark
          v-if="message.localOnly"
          role="img"
          data-testid="local-only-mark"
          :title="t('messenger.archive.localOnly')"
          :aria-label="t('messenger.archive.localOnly')"
        >
          <DeviceCopyIcon />
        </SC_LocalOnlyMark>
        <SC_SeenTick
          v-if="mark"
          role="img"
          :class="{ done: mark.done }"
          :title="mark.title"
          :aria-label="mark.title"
          :data-mark="mark.mark"
        >
          <DeliveryTicks :mark="mark.mark" />
        </SC_SeenTick>
        <SC_ReactionButton
          v-if="canReact && !selecting"
          ref="reactionTriggerRef"
          type="button"
          :title="t('messenger.reaction')"
          @click="toggleReactionPicker"
        >
          <SC_ReactionEmojiIcon>😀</SC_ReactionEmojiIcon>
        </SC_ReactionButton>

        <!-- Меню сообщения — одно на ленту (message-menu): его же открывают
             правая кнопка мыши и долгое нажатие. -->
        <SC_ActionsButton
          v-if="canShowActions && !selecting"
          type="button"
          data-testid="message-actions"
          aria-haspopup="menu"
          :aria-expanded="menuOpen"
          :title="t('messenger.actions')"
          :aria-label="t('messenger.actions')"
          @click.stop="onActionsClick"
        >
          <MoreOutlined />
        </SC_ActionsButton>
      </SC_MessageTime>

      <Teleport to="body">
        <SC_ReactionPicker
          v-if="showReactionPicker"
          ref="reactionPickerRef"
          class="reaction-picker"
          :style="pickerStyle || undefined"
        >
          <SC_ReactionPickerEmoji
            v-for="emoji in QUICK_REACTION_EMOJIS"
            :key="emoji"
            type="button"
            @click="onReactionClick(emoji)"
          >
            {{ emoji }}
          </SC_ReactionPickerEmoji>
        </SC_ReactionPicker>
      </Teleport>

      <SC_ReactionsRow v-if="message.reactions?.length">
        <SC_ReactionPill v-for="r in message.reactions" :key="r.key" :class="{ mine: r.my }">
          {{ r.key }}
          <SC_ReactionCount v-if="r.count > 1">{{ r.count }}</SC_ReactionCount>
        </SC_ReactionPill>
      </SC_ReactionsRow>
    </SC_MessageItem>
  </SC_MessageRow>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import Modal from '@/components/modal'
import { CheckOutlined, MoreOutlined, DeviceCopyIcon } from '@/components/icons'
import { isKeyboardClick } from '@/helpers/a11y/key-activate'
import { parseMeshDialogId } from '@/mesh/ids'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { appToast } from '@/b-components/app-toast'
import { isMeshTransport, type Message } from '../../types'
import { deliveryMark } from './delivery-mark'
import DeliveryTicks from './delivery-ticks.vue'
import { useMessengerStore } from '../../store'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from '../../store/consts'
import { chatUserAvatar, chatUserName, getAddressFromMatrixId } from '../../helpers'
import {
  formatDateTimeFromString as formatTime,
  formatMessageTime,
} from '@/helpers/common/date-formatter'
import { QUICK_REACTION_EMOJIS } from '../../store/consts'
import Avatar from '@/components/avatar/avatar.vue'
import ProfileLink from '../profile-link/profile-link.vue'
import AudioMessage from '../audio-message/audio-message.vue'
import ImageMessage from '../image-message/image-message.vue'
import VideoMessage from '../video-message/video-message.vue'
import FileMessage from '../file-message/file-message.vue'
import TransactionMessage from '../transaction-message/transaction-message.vue'
import IpfsFileMessage from '../ipfs-file-message/ipfs-file-message.vue'
import IpfsNameMessage from '../ipfs-file-message/ipfs-name-message.vue'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { parseSupportReport } from '../../lib/support-report'
import SupportReportBox from '../support-report/support-report-box.vue'
import { supportReportPreview } from '../../lib/support-report-preview'
import PostEmbed from '../post-embed/post-embed.vue'
import EntityEmbed from '../entity-embed/entity-embed.vue'
import MentionLink from '../mention-link/mention-link.vue'
import { plainMentions } from '../../lib/mentions'
import { messageText } from '../../lib/message-copy'
import LinkPreviewList from '@/components/link-preview-list/link-preview-list.vue'
import LinkPreview from '../link-preview/link-preview.vue'
import { formatMessageSegments, messageLinkPreview } from './helpers'
import { useReactionPicker } from './use-reaction-picker'
import {
  canReplyTo,
  isMeshReplyable as meshReplyable,
  isServerMessage,
} from '../../lib/message-selection'
import type { MessageMenuRequest } from '../message-menu/types'
import {
  SC_MessageItem,
  SC_AudioUrlMissing,
  SC_ReactionEmojiIcon,
  SC_ReactionCount,
  SC_MessageMeta,
  SC_MessageRow,
  SC_MessageTime,
  SC_SendFailed,
  SC_RetryButton,
  SC_SeenTick,
  SC_ReactionsRow,
  SC_ReactionPill,
  SC_ReactionButton,
  SC_ReactionPicker,
  SC_ReactionPickerEmoji,
  SC_AvatarSlot,
  SC_ActionsButton,
  SC_ReplyQuote,
  SC_ReplyQuoteName,
  SC_ReplyQuoteText,
  SC_MeshRouteButton,
  SC_MeshBindingNote,
  SC_UndecryptableNote,
  SC_EditedMark,
  SC_LocalOnlyMark,
  SC_SelectCheck,
} from './styled'

const props = withDefaults(
  defineProps<{
    message: Message
    showName?: boolean
    /** Показывать аватарку. Передаём false для подряд идущих сообщений того же
     *  отправителя — слот всё равно остаётся, чтобы выровнять колонку. */
    showAvatar?: boolean
    /** Своё сообщение прочитано собеседником (квитанции Matrix, use-read-receipts). */
    seen?: boolean
    /** Лента умеет выделять сообщения: в меню есть «Выбрать». */
    selectable?: boolean
    /** Включён режим выделения: кружок слева, меню и реакции спрятаны. */
    selecting?: boolean
    selected?: boolean
    /** Сообщение, на котором стоит поиск по чату: рамка вокруг. */
    found?: boolean
    /** К сообщению только что перешли (цитата, дата): на миг подсвечено. */
    flash?: boolean
    /** Цитата ответа ведёт к исходному сообщению (лента это умеет). */
    quoteLink?: boolean
    /** Меню этого сообщения открыто (у «⋯» — aria-expanded). */
    menuOpen?: boolean
  }>(),
  {
    showName: true,
    showAvatar: true,
    seen: false,
    selectable: false,
    selecting: false,
    selected: false,
    found: false,
    flash: false,
    quoteLink: false,
    menuOpen: false,
  }
)

const emit = defineEmits<{
  /** «⋯»: открыть меню сообщения у этой кнопки. */
  menu: [message: Message, request: MessageMenuRequest]
  'open-reply': [message: Message]
}>()

const store = useMessengerStore()
const router = useRouter()
const { t } = useI18n()

const timeShort = computed(() => formatMessageTime(props.message.timestamp))
const editedTitle = computed<string>(() =>
  props.message.editedAt
    ? t('messenger.editedAt', { time: formatTime(props.message.editedAt) })
    : ''
)
const timeIso = computed(() => {
  const date = new Date(props.message.timestamp)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
})

const isMine = computed<boolean>(
  () => props.message.senderId === 'me' || props.message.senderId === store.currentUser.id
)

/** Повторная отправка текста, который не ушёл (S35). */
function onDiscard(): void {
  const chatId = props.message.chatId
  if (!chatId) return
  Modal.confirm({
    title: t('messenger.deleteConfirmTitle'),
    content: t('messenger.discardUnsentText'),
    okText: t('messenger.deleteMessage'),
    danger: true,
    cancelText: t('messenger.cancel'),
    centered: true,
    onOk: () => store.discardMessage(chatId, props.message.id),
  })
}

function onRetry(): void {
  void store.retryMessage(props.message.chatId, props.message.id)
}

/** Сообщение через mesh-радио (src/mesh), а не через Matrix. */
const isMesh = computed<boolean>(() => isMeshTransport(props.message.transport))
const meshKind = computed(() =>
  isMesh.value ? (parseMeshDialogId(props.message.chatId)?.kind ?? null) : null
)
/** Meshtastic передаёт ответы и реакции по радио — если у сообщения есть id пакета. */
const isMeshReplyable = computed<boolean>(() => meshReplyable(props.message))

/** «…», «✓», «✓✓» у времени своего сообщения (delivery-mark.ts). */
const mark = computed(() =>
  deliveryMark(
    {
      status: props.message.status,
      transport: props.message.transport,
      mine: isMine.value,
      seen: props.seen,
      mesh: isMesh.value,
      meshKind: meshKind.value,
    },
    t
  )
)

const isCompact = computed<boolean>(() => !store.isFullScreen)

/** Адрес pocketnet, выделенный из matrix id отправителя. */
const senderAddress = computed<string | null>(() => {
  if (isMine.value) return null
  const id = props.message.senderId
  if (!id || id === 'me') return null
  return getAddressFromMatrixId(id)
})

const displayName = computed<string>(() => {
  if (isMine.value) return store.currentUser.name || t('messenger.you')
  // В mesh-канале отправитель — имя, которое написало его радио; его может не быть.
  if (isMesh.value) return props.message.senderName || t('mesh.chat.unknownSender')
  return chatUserName(props.message.senderId, store.userProfiles, props.message.senderName)
})

/** URL аватарки отправителя (или undefined, если ещё нет в кэше). */
const displayAvatar = computed<string | undefined>(() => {
  if (isMine.value) return store.currentUser.avatar
  return chatUserAvatar(senderAddress.value, store.userProfiles)
})

function ensureSenderProfile(): void {
  const addr = senderAddress.value
  if (!addr) return
  if (store.userProfiles[addr]) return
  store.fetchProfiles([addr])
}

watch(senderAddress, ensureSenderProfile, { immediate: true })

const messageSegments = computed(() => formatMessageSegments(props.message.text || ''))

/** Сведения о приложении для поддержки (lib/support-report). */
const supportReport = computed(() =>
  (props.message.type ?? 'text') === 'text' ? parseSupportReport(props.message.text || '') : null
)

/**
 * Адрес LXMF (`lxmf@<32 hex>`, как в ссылках NomadNet) в чужом сообщении:
 * написать по нему через Reticulum — когда узел есть в этой сборке.
 */
const reticulum = useReticulumStore()

/**
 * Запись связки с Reticulum в сообщении (зашифрованный JSON, use-mesh-share):
 * по ней приложение запоминает mesh-маршрут к собеседнику.
 */
const meshBinding = computed<boolean>(() => {
  const raw = props.message.rawContent as Record<string, unknown> | undefined
  return !!raw && typeof raw.bastyonMesh === 'object' && raw.bastyonMesh !== null
})

/** Сообщение ушло или пришло через mesh-сеть, а показано в чате Bastyon: «Через …». */
const viaMesh = computed<string | null>(() => {
  const transport = props.message.transport
  if (!isMeshTransport(transport) || props.message.chatId === store.activeChatId) return null
  return t('mesh.route.via', { net: t(`mesh.networks.${transport}`) })
})

/** Собеседник поделился адресом, а мы своим — ещё нет. */
const canShareBack = computed<boolean>(() => {
  if (!meshBinding.value || isMine.value || !reticulum.available) return false
  const contact = getAddressFromMatrixId(props.message.senderId)
  return !!contact && !useMeshRoutesStore().hasShared(contact)
})

async function shareBack(): Promise<void> {
  if (reticulum.status !== 'running' || !reticulum.address) {
    appToast.info({ message: t('mesh.share.startNode') })
    void router.push({ path: '/mesh', query: { net: 'reticulum' } })
    return
  }
  const result = await store.shareMeshBinding(props.message.chatId)
  if (result === 'failed') appToast.error({ message: t('mesh.share.failed') })
}

const lxmfAddress = computed<string | null>(() => {
  if (isMine.value || !reticulum.available || (props.message.type ?? 'text') !== 'text') {
    return null
  }
  // Со связкой маршрут уже в этом чате — отдельный чат LXMF не нужен.
  if (meshBinding.value) return null
  const match = /\blxmf@([0-9a-f]{32})\b/i.exec(props.message.text || '')
  return match ? match[1]!.toLowerCase() : null
})

async function writeViaReticulum(): Promise<void> {
  const address = lxmfAddress.value
  if (!address) return
  if (reticulum.status !== 'running' || !reticulum.address) {
    appToast.info({ message: t('mesh.share.startNode') })
    void router.push({ path: '/mesh', query: { net: 'reticulum' } })
    return
  }
  const name = isMesh.value ? reticulum.peerName(address) : displayName.value
  const id = await useMeshChatStore().ensureLxmfDialog(reticulum.address, address, name)
  await store.openChat(id)
}

const prefs = useAppPreferencesStore()
const previewItems = computed(() => {
  if (!prefs.linkPreviews) return []
  const urls = new Set(
    messageSegments.value.flatMap((seg) => (seg.kind === 'link' ? [seg.url] : []))
  )
  const allowExternal = !props.message.encrypted && !isMesh.value
  return [...urls]
    .map((url) => ({ url, preview: messageLinkPreview(url, allowExternal) }))
    .filter((item, index) => index === 0 || item.preview)
})

const canReact = computed<boolean>(() => {
  if (isMeshReplyable.value) return !isMine.value
  return isServerMessage(props.message) && !isMine.value
})

// Плавающий пикер реакций вынесен в use-reaction-picker (состояние, позиционирование,
// закрытие по клику-вне/скроллу, lifecycle). Отправку делает вызывающий компонент.
const {
  showReactionPicker,
  reactionTriggerRef,
  reactionPickerRef,
  pickerStyle,
  toggleReactionPicker,
  onReactionClick,
} = useReactionPicker({
  canReact,
  onReact: (key) => {
    const chatId = props.message.chatId
    if (!chatId) return
    if (isMesh.value) void useMeshChatStore().react(chatId, props.message.id, key)
    else store.sendReaction(chatId, props.message.id, key)
  },
})

// --- Меню сообщения (message-menu) ---

/** Реальное (отправленное) сообщение с matrix event-id ($...), не temp/pending. */
const isRealMessage = computed<boolean>(() => isServerMessage(props.message))
/** Есть что скопировать текстом. */
const hasText = computed<boolean>(
  () => !!messageText(props.message, (address) => store.userProfiles[address]?.name)
)
const canShowActions = computed<boolean>(
  () => canReplyTo(props.message) || (isRealMessage.value && !isMesh.value) || hasText.value
)

function onActionsClick(e: MouseEvent): void {
  const button = e.currentTarget
  if (!(button instanceof HTMLElement)) return
  emit('menu', props.message, {
    anchor: button,
    placement: 'topRight',
    keyboard: isKeyboardClick(e),
  })
}

/** Превью цитируемого сообщения (на которое отвечает текущее). Резолвится по
 *  загруженным сообщениям диалога; если оригинал не в списке — общий плейсхолдер. */
const undecryptable = computed<boolean>(() => props.message.text === ENCRYPTED_MESSAGE_PLACEHOLDER)

/** `deleted` — исходное удалено: переходить не к чему. */
const repliedPreview = computed<{ name: string; text: string; deleted?: boolean } | null>(() => {
  const rid = props.message.replyTo?.id
  if (!rid) return null
  const chatId = props.message.chatId
  if (isMesh.value && chatId) {
    // Mesh-переписка лежит в своём сторе, не среди сообщений Matrix.
    const rec = useMeshChatStore().messages[chatId]?.find((m) => m.id === rid)
    if (!rec) return { name: '', text: t('messenger.reply') }
    const name = rec.mine
      ? store.currentUser.name || t('messenger.you')
      : rec.senderName || t('mesh.chat.unknownSender')
    return { name, text: rec.text.slice(0, 80) }
  }
  const list = chatId ? store.messages[chatId] : null
  const ref = list?.find((m) => m.id === rid)
  if (!ref) return { name: '', text: t('messenger.reply') }
  const isRefMine = ref.senderId === 'me' || ref.senderId === store.currentUser.id
  // Имя в цитате — по кэшу профилей, а не то, что запомнилось при разборе
  // сообщения: тогда профиль мог быть ещё не загружен, и там лежал Matrix-id.
  const name = isRefMine
    ? store.currentUser.name || t('messenger.you')
    : chatUserName(ref.senderId, store.userProfiles, ref.senderName)
  if (ref.deleted) return { name, text: t('messenger.history.deletedPreview'), deleted: true }
  if (ref.text === ENCRYPTED_MESSAGE_PLACEHOLDER) {
    return { name, text: t('messenger.history.undecryptable') }
  }
  const text =
    ref.type && ref.type !== 'text'
      ? `[${ref.type}]`
      : (supportReportPreview(ref.text || '') ??
        plainMentions(ref.text || '', (address) => store.userProfiles[address]?.name).slice(0, 80))
  return { name, text }
})

/** Цитата — ссылка на исходное: лента умеет переходить, и оно не удалено. */
const quoteOpens = computed<boolean>(
  () =>
    props.quoteLink && !props.selecting && !!repliedPreview.value && !repliedPreview.value.deleted
)

function openReply(): void {
  if (quoteOpens.value) emit('open-reply', props.message)
}
</script>
