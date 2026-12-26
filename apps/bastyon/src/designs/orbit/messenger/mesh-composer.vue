<script setup lang="ts">
import VoiceFormat from '@/ui/mesh-voice/voice-format.vue'
import { ref, watch } from 'vue'
import { RadioTower, Paperclip, Mic, SendHorizontal, Smile, X, Square, QrCode } from '@lucide/vue'
import { generateQRCode } from '@/blockchain/utils/qr-code'
import { copyText } from '@/helpers/common/clipboard'
import { appToast } from '@/services/toast/app-toast'
import MeshKeyWarning from './mesh-key-warning.vue'
import { useMeshComposer } from '@/features/messenger/room/use-mesh-composer'
import type { useRoomActions } from './use-room-actions'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import EmojiPicker from '../controls/emoji-picker.vue'
import { SC_Settings } from './settings.styled'
import { SC_Tools } from './tools.styled'
const props = defineProps<{ dialogId: string; actions: ReturnType<typeof useRoomActions> }>()
const {
  t,
  insertQuote,
  networkName,
  network,
  dialog,
  recipient,
  blocked,
  toggleBlock,
  securityText,
  isOpenChannel,
  canSend,
  radioStateText,
  limit,
  inputValue,
  showEmojiPicker,
  handleInput,
  toggleEmojiPicker,
  onEmojiSelect,
  focusInput,
  setInputRef,
  tooLong,
  counterText,
  sending,
  canSubmit,
  submit,
  sendFiles,
  recording,
  voiceBusy,
  voiceAvailable,
  voiceFormat,
  startVoice,
  stopVoice,
  cancelVoice,
  voiceTitle,
  voiceTime,
  paperUri,
  sendPaper,
  onKeydown,
  messages,
} = useMeshComposer(props, props.actions.replyId)
const qr = ref('')
watch(paperUri, async (uri) => {
  qr.value = ''
  if (!uri) return
  const code = await generateQRCode(uri, { width: 640, errorCorrectionLevel: 'L' }).catch(
    () => null
  )
  if (paperUri.value === uri) qr.value = code || ''
})
async function copy() {
  if (!paperUri.value) return
  if (await copyText(paperUri.value)) appToast.success({ message: t('mesh.chat.paperCopied') })
  else appToast.error({ message: t('mesh.errors.generic', { code: 'clipboard' }) })
}
function pickEmoji(value: string) {
  onEmojiSelect(value)
  showEmojiPicker.value = false
}
function picked(event: Event) {
  const el = event.target as HTMLInputElement
  const list = Array.from(el.files || [])
  el.value = ''
  if (list.length) void sendFiles(list)
}
function back() {
  if (!recording.value) return false
  cancelVoice()
  return true
}
defineExpose({ back, focusInput })
</script>
<template>
  <div class="notice" data-testid="mesh-status">
    <VoiceFormat
      v-if="network === 'lxmf' && voiceAvailable && !dialog?.unverified"
      v-model="voiceFormat"
      :disabled="voiceBusy || recording || sending"
    />
    <span v-if="recipient" dir="ltr">{{ recipient }}</span>
    <OrbitButton v-if="recipient" variant="ghost" @click="toggleBlock">{{
      t(blocked ? 'messenger.unblockUser' : 'messenger.blockUser')
    }}</OrbitButton>
    <span :role="isOpenChannel ? 'alert' : 'status'"
      ><RadioTower :size="14" /> {{ networkName }} - {{ securityText }}</span
    >
    <span v-if="!blocked && !canSend && !dialog?.unverified && !dialog?.pendingPublicKey"
      >{{ radioStateText }}
      <RouterLink
        :to="{ path: '/mesh', query: { net: network === 'lxmf' ? 'reticulum' : network } }"
        >{{ t('mesh.chat.connect') }}</RouterLink
      ></span
    >
    <span v-else-if="!messages.length && !inputValue">{{
      t('mesh.chat.emptyHint', { limit })
    }}</span>
    <span v-if="inputValue.trim()" :role="tooLong ? 'alert' : 'status'" data-testid="mesh-bytes">{{
      counterText
    }}</span>
  </div>
  <MeshKeyWarning :id="dialogId" />
  <template v-if="!actions.selection.active && !dialog?.unverified">
    <OrbitButton
      v-if="network === 'lxmf' && actions.replyId.value"
      variant="soft"
      :disabled="sending"
      @click="insertQuote"
      >{{ t('mesh.route.quote') }}</OrbitButton
    >
    <SC_Tools :class="{ 'mesh-tools': !recording }" v-if="network === 'lxmf'">
      <input ref="files" hidden type="file" multiple @change="picked" />
      <template v-if="!recording">
        <OrbitButton
          variant="ghost"
          :disabled="!canSend || sending || tooLong"
          :icon-label="t('mesh.chat.attach')"
          @click="($refs.files as HTMLInputElement).click()"
          ><Paperclip :size="18"
        /></OrbitButton>
        <OrbitButton
          variant="ghost"
          :disabled="!canSend || sending"
          :icon-label="t('mesh.chat.paper')"
          @click="sendPaper"
          ><QrCode :size="18"
        /></OrbitButton>
      </template>
      <template v-else
        ><span role="status">{{ voiceTime }}</span
        ><OrbitButton variant="ghost" :icon-label="t('mesh.chat.voiceCancel')" @click="cancelVoice"
          ><X :size="18" /></OrbitButton
      ></template>
      <OrbitButton
        v-if="voiceAvailable"
        variant="soft"
        :disabled="!canSend || sending || voiceBusy"
        :icon-label="voiceTitle"
        @click="recording ? stopVoice() : startVoice()"
        ><Square v-if="recording" :size="18" /><Mic v-else :size="18"
      /></OrbitButton>
    </SC_Tools>
    <form class="composer" @submit.prevent="!recording && submit()">
      <OrbitButton
        variant="ghost"
        :icon-label="t('messenger.openEmojiPicker')"
        @click="toggleEmojiPicker"
        ><Smile :size="18"
      /></OrbitButton>
      <textarea
        :ref="setInputRef"
        v-model="inputValue"
        :disabled="sending || recording"
        data-testid="chat-input"
        :placeholder="t('mesh.chat.placeholder')"
        :aria-label="t('mesh.chat.placeholder')"
        rows="1"
        @input="handleInput"
        @keydown="onKeydown"
      />
      <OrbitButton
        type="submit"
        :disabled="!canSubmit || recording"
        :busy="sending"
        :icon-label="t('messenger.sendMessage')"
        ><SendHorizontal :size="18"
      /></OrbitButton>
    </form>
    <EmojiPicker v-if="showEmojiPicker" v-model:open="showEmojiPicker" @select="pickEmoji" />
  </template>
  <OrbitDialog
    v-if="paperUri"
    :open="true"
    :title="t('mesh.chat.paperTitle')"
    @update:open="paperUri = null"
  >
    <SC_Settings>
      <p>{{ t('mesh.chat.paperHint') }}</p>
      <img v-if="qr" class="qr" :src="qr" :alt="t('mesh.chat.paperTitle')" /><span>{{
        paperUri
      }}</span>
    </SC_Settings>
    <template #actions
      ><OrbitButton variant="soft" @click="copy">{{ t('mesh.chat.paperCopy') }}</OrbitButton
      ><OrbitButton @click="paperUri = null">{{ t('mesh.chat.paperDone') }}</OrbitButton></template
    >
  </OrbitDialog>
</template>
