<script setup lang="ts">
import { computed, ref, useTemplateRef, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { ImagePlus, Smile, Send, X, CornerDownRight } from '@lucide/vue'
import { useAutoGrow } from '@/composables/use-auto-grow'
import { useTorMedia } from '@/composables/use-tor-media'
import { useCommentActions } from './use-comment-actions'
import { vFieldList } from '../overlays/field-list'
import OrbitButton from '../controls/orbit-button.vue'
import EmojiPicker from '../controls/emoji-picker.vue'
import { SC_Composer } from './composer.styled'

const { t } = useI18n()
const {
  field,
  mentions,
  form,
  filteredMentionUsers: users,
  onComposerFocus,
  closeReply,
  target,
  canSend,
} = useCommentActions()
const {
  isRootReplyActive: root,
  replyDraft: draft,
  replyImages: images,
  replyImagesFull,
  replyImagesProcessing: processing,
  replySubmitting: sending,
  replyUploading: uploading,
  rootLengthHint: hint,
  rootLengthValid,
  hasReplyContent,
  showMentionList,
  mentionHighlightIndex,
} = form
const placeholder = computed(() =>
  t(root.value ? 'comments.composerPlaceholder' : 'comments.replyPlaceholder')
)
const { imageBlocked } = useTorMedia()
const picker = ref(false)
const fileInput = useTemplateRef<HTMLInputElement>('files')
// При переходе от корневой формы к ответу обе формы обновляются за один
// проход. Удаление старой формы не должно сбрасывать ссылку на новую.
const inputField = useTemplateRef<HTMLTextAreaElement>('inputField')
onMounted(() => {
  field.value = inputField.value
})
onBeforeUnmount(() => {
  if (field.value === inputField.value) field.value = null
})
useAutoGrow(() => inputField.value, draft)
function closeMentions() {
  showMentionList.value = false
}
function focus() {
  if (root.value) form.onRootBarFocus()
  onComposerFocus()
  void nextTick(() => field.value?.form?.scrollIntoView({ block: 'nearest' }))
}
function input(event: Event) {
  if (root.value) form.handleRootReplyInput(event)
  else {
    draft.value = (event.target as HTMLTextAreaElement).value
    form.handleReplyInput(event)
  }
}
function filesChanged(event: Event) {
  const el = event.target as HTMLInputElement
  if (el.files) form.addReplyImages(Array.from(el.files))
  el.value = ''
}
function keydown(event: KeyboardEvent) {
  if (!canSend.value || uploading.value) return
  form.handleReplyKeydown(event)
  if (event.defaultPrevented) event.stopPropagation()
}
function emoji(value: string) {
  picker.value = false
  form.insertRootEmoji(value)
}
</script>
<template>
  <SC_Composer @submit.prevent="canSend && form.sendReply()">
    <div v-if="!root" class="replying">
      <CornerDownRight :size="16" />
      <strong>{{ target?.userprofile?.name || target?.address || t('comments.deleted') }}</strong>
      <OrbitButton
        variant="ghost"
        :icon-label="t('comments.cancel')"
        :disabled="uploading"
        @click="closeReply"
        ><X :size="18"
      /></OrbitButton>
    </div>
    <textarea
      ref="inputField"
      rows="2"
      :aria-label="placeholder"
      :placeholder="placeholder"
      :value="draft"
      :readonly="uploading"
      :aria-invalid="!!hint?.isOver"
      @focus="focus"
      @input="input"
      @keydown="keydown"
      @paste="form.handleReplyPaste"
    />
    <div
      v-if="showMentionList && users.length"
      :ref="(el) => (mentions = el as HTMLElement | null)"
      class="mentions"
      v-field-list="{ anchor: inputField, dismiss: closeMentions }"
      @mousedown.prevent
    >
      <button
        v-for="(user, index) in users"
        type="button"
        :key="user.address"
        :data-current="index === mentionHighlightIndex"
        tabindex="-1"
        @click="form.selectMentionUser(user)"
      >
        {{ user.name }}
      </button>
    </div>
    <div v-if="images.length || processing" class="attachments">
      <div v-for="image in images" :key="image.id">
        <img
          v-if="!imageBlocked || image.src.startsWith('data:')"
          :src="image.src"
          referrerpolicy="no-referrer"
          :alt="t('comments.imageAlt')"
        />
        <OrbitButton
          variant="soft"
          :icon-label="t('comments.removeImage')"
          :disabled="uploading"
          @click="form.removeReplyImage(image.id)"
          ><X :size="16"
        /></OrbitButton>
      </div>
    </div>
    <small v-if="hint" role="status" :data-over="hint.isOver">{{ hint.text }}</small>
    <div class="tools">
      <input ref="files" type="file" accept="image/*" multiple hidden @change="filesChanged" />
      <OrbitButton
        variant="ghost"
        :icon-label="t('comments.attachImage')"
        :title="t('comments.attachImage')"
        :disabled="replyImagesFull || uploading"
        :busy="!!processing"
        @click="fileInput?.click()"
        ><ImagePlus :size="20"
      /></OrbitButton>
      <OrbitButton
        variant="ghost"
        :icon-label="t('comments.emoji')"
        :disabled="uploading"
        @click="picker = true"
        ><Smile :size="20"
      /></OrbitButton>
      <OrbitButton
        type="submit"
        :busy="sending"
        :disabled="!canSend || !hasReplyContent || !rootLengthValid || !!processing"
        :icon-label="t('comments.send')"
        :title="t('comments.send')"
        ><Send :size="19"
      /></OrbitButton>
    </div>
    <EmojiPicker v-if="picker" v-model:open="picker" @select="emoji" />
  </SC_Composer>
</template>
