<script setup lang="ts">
import { useMeshActions } from '@/features/messenger/room/use-mesh-actions'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { TriangleAlert, HardDrive, Ellipsis } from '@lucide/vue'
import type { Message } from '@/features/messenger/types'
import { chatUserName } from '@/features/messenger/helpers'
import { parseSupportReport } from '@/features/messenger/lib/support-report'
import { useMessageContent } from '@/features/messenger/room/use-message-content'
import { isMeshTransport } from '@/features/messenger/types'
import { canReplyTo } from '@/features/messenger/lib/message-selection'
import type { useRoomActions } from './use-room-actions'
import RoomText from './room-text.vue'
import RoomAttachment from './room-attachment.vue'
import { lastMessageMark } from '@/features/messenger/list/last-message-mark'
import { useMessengerStore } from '@/features/messenger/store'
import { formatClock, formatLongDate } from '@/helpers/common/date-formatter'
const props = defineProps<{
  actions: ReturnType<typeof useRoomActions>
  message: Message
  previous?: Message
  seen: boolean
  highlighted: boolean
}>()
const store = useMessengerStore()
const { t } = useI18n()
const mine = computed(
  () => props.message.senderId === 'me' || props.message.senderId === store.currentUser.id
)
const mark = computed(() =>
  mine.value && !props.message.deleted ? lastMessageMark(props.message, props.seen, t) : null
)
const day = computed(
  () =>
    !props.previous ||
    new Date(props.previous.timestamp).toDateString() !==
      new Date(props.message.timestamp).toDateString()
)
const sender = computed(() =>
  !mine.value &&
  (store.activeDialog?.group || isMeshTransport(props.message.transport)) &&
  (day.value || props.previous?.senderId !== props.message.senderId)
    ? isMeshTransport(props.message.transport)
      ? props.message.senderName || t('mesh.chat.unknownSender')
      : chatUserName(props.message.senderId, store.userProfiles, props.message.senderName)
    : ''
)
const { meshBinding, viaMesh, canShareBack, shareBack, lxmfAddress, writeViaReticulum } =
  useMeshActions(
    props,
    mine,
    computed(() => isMeshTransport(props.message.transport)),
    computed(() => props.actions.author(props.message))
  )
const content = useMessageContent(props)
const legacyReport = computed(() => parseSupportReport(props.message.text || ''))
const { repliedPreview, undecryptable } = content
const { selection } = props.actions
defineEmits<{ quote: [message: Message] }>()
</script>
<template>
  <div v-if="day" class="day">{{ formatLongDate(message.timestamp) }}</div>
  <!-- Reserve dragging for text until the user chooses Select from the message menu. -->
  <div
    :data-event="message.id"
    :data-message-id="message.deleted ? undefined : message.id"
    :data-select-id="selection.active && !message.deleted ? message.id : undefined"
    :data-reply-id="!message.deleted && canReplyTo(message) ? message.id : undefined"
    :data-selected="selection.has(message.id)"
    :data-highlight="highlighted || undefined"
    :data-mine="mine"
    class="event"
  >
    <button
      type="button"
      role="checkbox"
      v-if="selection.active && !message.deleted"
      class="check"
      :aria-checked="selection.has(message.id)"
      :aria-label="t('messenger.selection.toggle')"
    ></button>
    <div class="bubble">
      <strong v-if="sender">{{ sender }}</strong>
      <span v-if="message.deleted">{{ t('messenger.history.deletedPreview') }}</span>
      <template v-else>
        <button
          v-if="repliedPreview"
          type="button"
          class="quote"
          data-testid="reply-quote"
          :disabled="repliedPreview.deleted"
          :aria-label="t('messenger.jump.original')"
          @click="$emit('quote', message)"
        >
          <strong>{{ repliedPreview.name }}</strong
          >{{ repliedPreview.text }}
        </button>
        <span v-if="undecryptable">{{ t('messenger.history.undecryptable') }}</span>
        <RoomAttachment
          v-else-if="message.type && message.type !== 'text'"
          :message="message"
          :mine="mine"
        />
        <details v-else-if="legacyReport" class="message-report">
          <summary>
            {{ t('messenger.supportReport.title') }}
            <span v-if="legacyReport.total > 1">{{
              t('messenger.supportReport.part', {
                part: legacyReport.part,
                total: legacyReport.total,
              })
            }}</span>
          </summary>
          <pre tabindex="0">{{ legacyReport.body }}</pre>
        </details>
        <RoomText
          v-else
          :content="content"
          :private-message="
            !!message.encrypted ||
            isMeshTransport(message.transport) ||
            message.status === 'sending' ||
            message.status === 'failed'
          "
        />
        <small v-if="meshBinding">{{
          t(mine ? 'mesh.route.bindingMine' : 'mesh.route.bindingTheirs')
        }}</small>
        <div class="pills" v-if="canShareBack || lxmfAddress">
          <button v-if="canShareBack" type="button" @click="shareBack">
            {{ t('mesh.route.shareBack') }}
          </button>
          <button v-if="lxmfAddress" type="button" @click="writeViaReticulum">
            {{ t('mesh.share.write') }}
          </button>
        </div>
        <div v-if="message.reactions?.length" class="pills">
          <button
            v-for="r in message.reactions"
            :key="r.key"
            type="button"
            :aria-pressed="r.my"
            :disabled="r.my || !actions.canReact(message)"
            @click="actions.react(message, r.key)"
          >
            {{ r.key }} {{ r.count }}
          </button>
        </div>
      </template>
      <span class="meta">
        <HardDrive
          v-if="message.localOnly"
          :aria-label="t('messenger.archive.localOnly')"
          :size="13"
        />
        <span v-if="message.editedAt">{{ t('messenger.edited') }}</span>
        <span v-if="viaMesh">{{ viaMesh }}</span
        ><time>{{ formatClock(message.timestamp) }}</time>
        <span v-if="mark" :title="mark.title" :aria-label="mark.title" :data-seen="mark.done">{{
          mark.mark
        }}</span>
        <button
          v-if="!message.deleted && !selection.active"
          type="button"
          class="more"
          data-testid="message-actions"
          :aria-label="t('messenger.actions')"
          @click="actions.open(message.id)"
        >
          <Ellipsis :size="18" />
        </button>
      </span>
      <div v-if="mine && message.status === 'failed'" class="failed">
        <TriangleAlert :size="14" />{{
          t(message.deliveryUnknown ? 'mesh.chat.deliveryUnknown' : 'messenger.notSent')
        }}
        <button type="button" @click="store.retryMessage(message.chatId, message.id)">
          {{ t('messenger.retrySend') }}
        </button>
        <button
          v-if="!isMeshTransport(message.transport)"
          type="button"
          @click="actions.requestDelete([message], true)"
        >
          {{ t('messenger.deleteMessage') }}
        </button>
      </div>
    </div>
  </div>
</template>
