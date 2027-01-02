<script setup lang="ts">
import VideoReview from '@/ui/chat-video/review.vue'
import VoiceFormat from '@/ui/mesh-voice/voice-format.vue'
import { archiveBoundaryOf, ARCHIVE_TAIL } from '@/features/messenger/lib/archive-merge'
import { isMeshDialogId } from '@/mesh/ids'
import MeshComposer from './mesh-composer.vue'
import MeshAddresses from './mesh-addresses.vue'
import MeshRoute from './mesh-route.vue'
import { computed, ref, watch } from 'vue'
import { useRoomNavigation } from '@/features/messenger/room/use-room-navigation'
import { useSearchHighlight } from '@/features/messenger/room/use-search-highlight'
import { useRoomMedia } from './use-room-media'
import { useRoomActions } from './use-room-actions'
import RoomActions from './room-actions.vue'
import RoomTransfer from './room-transfer.vue'
import RoomSearch from './room-search.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import { ArrowDown, SendHorizontal, Paperclip, Mic, LockKeyhole, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { MessageHit } from '@/features/messenger/list/use-message-search'
import AccountSummary from '../controls/account-summary.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitLoader from '../loader/orbit-loader.vue'
import { useSupportChat } from '@/features/messenger/room/use-support-chat'
import SupportReportBar from './support-report-bar.vue'
import RoomHeading from './room-heading.vue'
import RoomMessage from './room-message.vue'
import { useRoomScroll, type RoomPosition } from './use-room-scroll'
import { useRoom } from './use-room'
import { SC_Room } from './room.styled'
const props = defineProps<{
  chatId: string
  target: string | null
  detail: boolean
  hit?: MessageHit & { query: string }
  positions: Map<string, RoomPosition>
}>()
const { t } = useI18n()
const {
  shown,
  hidden,
  hiddenBelow,
  canLoad,
  loading,
  older,
  away,
  scroll,
  latest,
  viewport,
  reveal,
} = useRoomScroll(props)
const {
  store,
  replyId,
  routed,
  mentions,
  partner,
  focusInput,
  replying,
  partnerName,
  partnerAvatar,
  reputation,
  subscribersCount,
  subscribesCount,
  seenIds,
  text,
  creating,
  reinviting,
  allowed,
  roomAvailable,
  changed,
  acceptKeys,
  lines,
  errorText,
  errorDetails,
  keydown,
  send,
  reinvite,
} = useRoom(props, latest)
const { isSupportChat } = useSupportChat(() => partner.value)
const mesh = isMeshDialogId(props.chatId)
const radio = ref<InstanceType<typeof MeshComposer>>()
const archiveBoundary = computed(() => archiveBoundaryOf(store.activeMessages))
const actions = useRoomActions(
  props.chatId,
  viewport,
  () => (mesh ? radio.value?.focusInput() : focusInput()),
  allowed,
  replyId
)
const { selection, gestures } = actions
const navigation = useRoomNavigation(
  computed(() => props.chatId || null),
  () => store.activeMessages,
  () => !!props.chatId && !mesh,
  reveal
)
const { jump, jumpReturnTo, jumpFlashId, searchCurrentId, searchTokens, roomSearch } = navigation
const searchOpen = ref(false)
const toggleSearch = () => (searchOpen.value = !searchOpen.value)
watch(searchOpen, (v) => {
  if (!v) roomSearch.clear()
})
let landed: MessageHit | undefined
watch(
  [() => props.hit, () => store.isMessagesLoading],
  ([hit, loading]) => {
    if (
      !hit ||
      hit.chatId !== props.chatId ||
      landed === hit ||
      (loading && !store.activeMessages.some((m) => m.id === hit.message.id))
    )
      return
    landed = hit
    searchOpen.value = true
    roomSearch.openAt(hit.query, hit.message)
  },
  { immediate: true, flush: 'post' }
)
useSearchHighlight({
  list: () => viewport.value,
  tokens: () => searchTokens.value,
  currentId: () => searchCurrentId.value,
  rows: () => shown.value,
})
const {
  isRecording,
  isCapturing,
  isLocked,
  recordingDuration,
  holdHint,
  onPressStart,
  startLocked,
  cancelRecording,
  stopRecording,
  recordingName,
  blocked,
  attachments,
  attach,
  picked,
  isDragging,
  transfer,
} = useRoomMedia(mesh ? '' : props.chatId, allowed, partner, latest, routed)
function back() {
  if (radio.value?.back()) return true
  if (isRecording.value) {
    cancelRecording()
    return true
  }
  if (mentions.open.value) {
    mentions.close()
    return true
  }
  if (actions.back()) return true
  if (searchOpen.value) {
    searchOpen.value = false
    return !props.hit
  }
  return false
}
defineExpose({ toggleSearch, back })
</script>
<template>
  <SC_Room ref="roomEl" :data-drag="isDragging" data-testid="chat-room">
    <div v-if="!detail" class="heading"><RoomHeading @search="toggleSearch" /></div>
    <RoomSearch v-model:open="searchOpen" :navigation="navigation" />
    <div v-if="target" class="start">
      <div>
        <AccountSummary :title="partnerName || target" :image="partnerAvatar" />
        <dl>
          <div>
            <dt>{{ t('messenger.reputation') }}</dt>
            <dd>{{ reputation }}</dd>
          </div>
          <div>
            <dt>{{ t('messenger.subscribers') }}</dt>
            <dd>{{ subscribersCount }}</dd>
          </div>
          <div>
            <dt>{{ t('messenger.subscriptions') }}</dt>
            <dd>{{ subscribesCount }}</dd>
          </div>
        </dl>
        <p>{{ t('messenger.firstMessageHint', { name: partnerName || target }) }}</p>
      </div>
    </div>
    <div v-else class="history">
      <div
        ref="viewport"
        class="viewport"
        tabindex="0"
        :aria-label="t('messenger.messages')"
        data-testid="chat-history"
        @scroll="scroll"
        @pointerdown="actions.pointer"
        @click.capture="actions.click"
        @contextmenu="gestures.onContextMenu"
        @dragstart="gestures.onDragStart"
      >
        <div ref="content" class="content">
          <div v-if="loading" class="note" role="status">
            <OrbitLoader />{{ t('messenger.loadingMessages') }}
          </div>
          <div v-else-if="store.activeHistory?.error" class="note" role="alert">
            {{ errorText }}
            <small v-if="errorDetails">{{ errorDetails }}</small>
            <OrbitButton variant="soft" @click="store.loadMessages(chatId, true)">{{
              t('messenger.history.retry')
            }}</OrbitButton>
          </div>
          <div v-else-if="hidden || canLoad" class="note">
            <OrbitButton variant="soft" data-testid="chat-older" @click="older()">{{
              t('search.loadMore')
            }}</OrbitButton>
          </div>
          <div v-else-if="!mesh && lines.length" class="note">
            <span v-for="line in lines" :key="line">{{ line }}</span>
          </div>
          <template v-for="(message, i) in shown" :key="message.id">
            <div v-if="message.id === archiveBoundary" class="note" data-testid="archive-divider">
              {{ t('messenger.archive.divider') }}
            </div>
            <RoomMessage
              :message="message"
              :previous="shown[i - 1]"
              :seen="seenIds.has(message.id)"
              :highlighted="(jumpFlashId || searchCurrentId) === message.id"
              :actions="actions"
              @quote="jump.toReply"
          /></template>
          <div
            v-if="archiveBoundary === ARCHIVE_TAIL && !hiddenBelow"
            class="note"
            data-testid="archive-divider"
          >
            {{ t('messenger.archive.dividerAll') }}
          </div>
          <SupportReportBar
            class="support-diagnostics"
            v-if="
              isSupportChat &&
              roomAvailable &&
              !hiddenBelow &&
              !store.activeMeshRoute?.viaMesh &&
              !store.activeMeshRoute?.blocked
            "
            :chat-id="chatId"
          />
        </div>
      </div>
      <OrbitButton
        v-if="jumpReturnTo || away"
        class="latest"
        :icon-label="t(jumpReturnTo ? 'messenger.jump.back' : 'messenger.search.toLatest')"
        @click="jumpReturnTo ? jump.back() : latest()"
        ><ArrowDown :size="18"
      /></OrbitButton>
    </div>
    <div v-if="changed" class="notice" role="alert">
      {{ t('messenger.keyChangedBanner')
      }}<OrbitButton variant="soft" @click="acceptKeys">{{
        t('messenger.keyChangedAccept')
      }}</OrbitButton>
    </div>
    <div v-if="store.activeDialog?.peerLeft" class="notice" role="status">
      {{ t('messenger.peerLeft')
      }}<OrbitButton variant="soft" :busy="reinviting" @click="reinvite">{{
        t('messenger.reinvite')
      }}</OrbitButton>
    </div>
    <MeshAddresses v-if="!mesh && !target && store.meshAddresses?.length" />
    <MeshRoute
      v-if="!mesh && !target && store.activeMeshRoute"
      :route="store.activeMeshRoute"
      :room="chatId"
    />
    <RoomActions :actions="actions" :allowed="allowed && !isRecording" />
    <div v-if="recordingName || (holdHint && !isRecording)" role="status" class="notice">
      {{
        recordingName
          ? t('messenger.recordingNamed', { name: recordingName })
          : t('messenger.holdToRecord')
      }}
    </div>
    <div
      class="mentions"
      v-if="mentions.open.value && !selection.active && !isRecording"
      data-testid="mention-picker"
    >
      <button
        v-for="(member, i) in mentions.shown.value"
        :key="member.id"
        :data-active="i === mentions.active.value"
        type="button"
        @mousedown.prevent
        @click="mentions.pick(member)"
      >
        {{ member.name }}
      </button>
    </div>
    <div
      v-if="
        !mesh &&
        !selection.active &&
        (routed.counter || routed.canQuote || routed.pending || routed.voice.recording)
      "
      class="notice"
      role="status"
      data-testid="route-draft"
    >
      <VoiceFormat
        v-if="routed.options.net === 'lxmf' && !routed.pending && routed.voice.available"
        :model-value="routed.voice.format"
        @update:model-value="routed.selectFormat"
        :disabled="routed.busy || routed.voice.busy || routed.voice.recording"
      />
      <span v-if="routed.counter">{{ routed.counter }}</span>
      <OrbitButton v-if="routed.canQuote" variant="soft" @click="routed.insertQuote">{{
        t('mesh.route.quote')
      }}</OrbitButton>
      <span v-if="routed.pending"
        >{{ routed.fileLabel }}
        <OrbitButton variant="soft" :disabled="routed.busy" @click="routed.clear">{{
          t('messenger.cancel')
        }}</OrbitButton></span
      >
      <span v-if="routed.voice.recording">
        <OrbitButton @click="routed.voice.stop"
          >{{ t('mesh.route.stop') }} ({{ routed.voice.seconds }})</OrbitButton
        >
        <OrbitButton variant="soft" @click="routed.voice.cancel">{{
          t('messenger.cancel')
        }}</OrbitButton>
      </span>
    </div>
    <MeshComposer v-if="mesh" ref="radio" :dialog-id="chatId" :actions="actions" />
    <form
      v-else
      v-show="!selection.active"
      ref="composer"
      class="composer"
      @submit.prevent="!isRecording && send()"
    >
      <template v-if="isRecording">
        <span class="timer" data-testid="voice-timer" :data-live="isCapturing">{{
          recordingDuration
        }}</span>
        <template v-if="isLocked">
          <OrbitButton variant="ghost" :icon-label="t('messenger.cancel')" @click="cancelRecording"
            ><X :size="18"
          /></OrbitButton>
          <OrbitButton :icon-label="t('messenger.sendVoiceMessage')" @click="stopRecording"
            ><SendHorizontal :size="18"
          /></OrbitButton>
        </template>
        <span v-else class="slide"
          >{{ t('messenger.slideToCancel') }}
          <LockKeyhole :size="16" :aria-label="t('messenger.slideToLock')"
        /></span>
      </template>
      <VideoReview ref="videoReview" />
      <input ref="picker" type="file" hidden multiple @change="picked" />
      <OrbitMenu
        v-if="
          !target &&
          !isRecording &&
          allowed &&
          (!actions.reply.value || routed.options.net === 'lxmf') &&
          routed.options.media &&
          !routed.pending &&
          !routed.busy &&
          !routed.voice.recording
        "
        compact
        :items="attachments"
        :label="t('messenger.attach')"
        @select="attach"
        ><Paperclip :size="19"
      /></OrbitMenu>
      <textarea
        ref="input"
        v-show="!isRecording"
        v-model="text"
        rows="1"
        :disabled="!allowed"
        data-testid="chat-input"
        :aria-label="t('messenger.inputPlaceholder')"
        :placeholder="t('messenger.inputPlaceholder')"
        @keydown="keydown($event)"
        @input="mentions.update"
        @click="mentions.update"
        @keyup.left="mentions.update"
        @keyup.right="mentions.update"
        @keyup.home="mentions.update"
        @keyup.end="mentions.update"
      />
      <OrbitButton
        v-if="
          routed.options.net === 'lxmf' &&
          !routed.pending &&
          !routed.busy &&
          !routed.voice.recording
        "
        :icon-label="t('mesh.chat.voice')"
        :title="t(routed.voice.available ? 'mesh.chat.voice' : 'mesh.chat.voiceUnsupported')"
        :disabled="!allowed || routed.voice.busy || !routed.voice.available"
        @click="routed.record"
        ><Mic :size="19"
      /></OrbitButton>
      <OrbitButton
        v-if="
          !isRecording && (routed.pending || !!target || !!text.trim() || !!actions.reply.value)
        "
        type="submit"
        :icon-label="t('messenger.sendMessage')"
        :disabled="routed.disabled || !allowed"
        :busy="creating || replying"
        ><SendHorizontal :size="20"
      /></OrbitButton>
      <OrbitButton
        v-else-if="!isLocked && !routed.handles"
        class="mic"
        :disabled="blocked"
        :icon-label="
          t(isRecording ? 'messenger.recordingInProgress' : 'messenger.recordVoiceMessage')
        "
        @pointerdown="onPressStart"
        @contextmenu.prevent
        @mousedown.prevent
        @touchstart.prevent
        @click="$event.detail === 0 && startLocked()"
        ><Mic :size="19"
      /></OrbitButton>
    </form>
    <RoomTransfer
      v-if="partner && routed.options.pkoin"
      :open="transfer"
      :to-address="partner"
      :chat-id="chatId"
      @close="transfer = false"
      @sent="latest"
    />
  </SC_Room>
</template>
