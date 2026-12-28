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
        <div v-if="messageSegments.length" class="message-inline">
          <template v-for="(seg, idx) in messageSegments" :key="idx">
            <span v-if="seg.kind === 'text'">{{ seg.text }}</span>
            <a
              v-else-if="seg.kind === 'link'"
              class="message-url"
              :href="seg.url"
              target="_blank"
              rel="noopener noreferrer"
              >{{ seg.label }}</a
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
        <LinkPreviewList
          :key="message.id"
          :items="previewItems"
          v-slot="{ item: { preview, url } }"
        >
          <div v-if="preview" class="message-preview">
            <TransactionPreview
              v-if="preview.kind === 'transaction'"
              :txid="preview.txid"
              :automatic="preview.automatic"
              :url="url"
            />
            <PostEmbed v-else-if="preview.kind === 'post'" :target="preview.target" />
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
        <span>{{
          t(message.deliveryUnknown ? 'mesh.chat.deliveryUnknown' : 'messenger.notSent')
        }}</span>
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
          :ref="bindTrigger"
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
        <SC_ReactionPicker v-if="showReactionPicker" :ref="bindPicker" class="reaction-picker">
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
import { useMeshActions } from '@/features/messenger/room/use-mesh-actions'
import Modal from '@/components/modal'
import { CheckOutlined, MoreOutlined, DeviceCopyIcon } from '@/components/icons'
import { isKeyboardClick } from '@/helpers/a11y/key-activate'
import { parseMeshDialogId } from '@/mesh/ids'
import { canReactOnRoute } from '@/features/messenger/room/route-capabilities'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { isMeshTransport, type Message } from '@/features/messenger/types'
import { deliveryMark } from '@/features/messenger/list/delivery-mark'
import DeliveryTicks from './delivery-ticks.vue'
import { useMessengerStore } from '@/features/messenger/store'
import { chatUserAvatar, chatUserName, getAddressFromMatrixId } from '@/features/messenger/helpers'
import {
  formatDateTimeFromString as formatTime,
  formatMessageTime,
} from '@/helpers/common/date-formatter'
import { QUICK_REACTION_EMOJIS } from '@/features/messenger/store/consts'
import Avatar from '@/components/avatar/avatar.vue'
import ProfileLink from '../profile-link/profile-link.vue'
import AudioMessage from '../audio-message/audio-message.vue'
import ImageMessage from '../image-message/image-message.vue'
import VideoMessage from '../video-message/video-message.vue'
import FileMessage from '../file-message/file-message.vue'
import TransactionPreview from '../transaction-message/transaction-preview.vue'
import TransactionMessage from '../transaction-message/transaction-message.vue'
import IpfsFileMessage from '../ipfs-file-message/ipfs-file-message.vue'
import IpfsNameMessage from '../ipfs-file-message/ipfs-name-message.vue'
import { parseSupportReport } from '@/features/messenger/lib/support-report'
import SupportReportBox from '../support-report/support-report-box.vue'
import PostEmbed from '../post-embed/post-embed.vue'
import EntityEmbed from '../entity-embed/entity-embed.vue'
import MentionLink from '../mention-link/mention-link.vue'
import { messageText } from '@/features/messenger/lib/message-copy'
import LinkPreviewList from '@/components/link-preview-list/link-preview-list.vue'
import LinkPreview from '../link-preview/link-preview.vue'
import { useMessageContent } from '@/features/messenger/room/use-message-content'
import { useReactionPicker } from './use-reaction-picker'
import { canReplyTo, isServerMessage } from '@/features/messenger/lib/message-selection'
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

const { messageSegments, previewItems, repliedPreview, undecryptable } = useMessageContent(props)

/** Сведения о приложении для поддержки (lib/support-report). */
const supportReport = computed(() =>
  (props.message.type ?? 'text') === 'text' ? parseSupportReport(props.message.text || '') : null
)

const { meshBinding, viaMesh, canShareBack, shareBack, lxmfAddress, writeViaReticulum } =
  useMeshActions(props, isMine, isMesh, displayName)
const canReact = computed<boolean>(() => {
  return !isMine.value && canReactOnRoute(store.activeMeshRoute, store.activeChatId, props.message)
})

// Плавающий пикер реакций вынесен в use-reaction-picker (состояние, позиционирование,
// закрытие по клику-вне/скроллу, lifecycle). Отправку делает вызывающий компонент.
const { showReactionPicker, bindTrigger, bindPicker, toggleReactionPicker, onReactionClick } =
  useReactionPicker({
    canReact,
    onReact: (key) => {
      const chatId = props.message.chatId
      if (!chatId || !canReact.value) return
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
  () => isMesh.value || canReplyTo(props.message) || isRealMessage.value || hasText.value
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

/** Цитата — ссылка на исходное: лента умеет переходить, и оно не удалено. */
const quoteOpens = computed<boolean>(
  () =>
    props.quoteLink && !props.selecting && !!repliedPreview.value && !repliedPreview.value.deleted
)

function openReply(): void {
  if (quoteOpens.value) emit('open-reply', props.message)
}
</script>
