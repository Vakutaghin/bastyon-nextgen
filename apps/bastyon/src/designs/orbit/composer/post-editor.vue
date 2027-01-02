<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  FileText,
  ImagePlus,
  Video,
  Smile,
  ListChecks,
  SlidersHorizontal,
  ChevronDown,
  Send,
  CircleHelp,
  X,
  PenLine,
  Trash2,
} from '@lucide/vue'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { userMarkOf } from '@/services/user-marks'
import { MAX_TAGS, VIDEO_ACCEPT } from '@/features/posts/composer-constants'
import { vFieldList } from '../overlays/field-list'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import AccountSummary from '../controls/account-summary.vue'
import EmojiPicker from '../controls/emoji-picker.vue'
import Confirmation from '../actions/confirmation.vue'
import LinkCard from '../media/link-card.vue'
import { SC_Links } from '../media/links.styled'
import { useEditor, type EditorProps } from './use-editor'
import { SC_Editor, SC_Card, SC_Actions } from './styled'
import TagField from './tag-field.vue'
import PostOptions from './post-options.vue'
import VideoPanel from './video-panel.vue'
import VoiceButton from './voice-button.vue'
const ArticleEditor = defineAsyncComponent(() => import('./article-editor.vue'))
const Photos = defineAsyncComponent(() => import('./photos.vue'))
const AudioList = defineAsyncComponent(() => import('./audio-list.vue'))
const PollFields = defineAsyncComponent(() => import('./poll-fields.vue'))
const props = defineProps<EditorProps>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const { imageBlocked, mediaBlocked } = useTorMedia()
const {
  editor,
  files,
  input,
  labels,
  settingsOpen,
  clearing,
  title,
  busy,
  missing,
  publishedPoll,
  name,
  profile,
  publish,
} = useEditor(props, () => emit('close'))
const {
  isEdit,
  isRepost,
  articleMode,
  articleContent,
  articleCover,
  coverBusy,
  articleUploading,
  caption,
  message,
  submitting,
  needsCaption,
  parsedVideo,
  hasUploadedVideo,
  isAudioPost,
  linkPreviewUrl,
  images,
  imagesFull,
  tags,
  tagsFull,
  tagInput,
  language,
  pollActive,
  waitingForVideo,
  canReset,
  audioFailed,
  canPublish,
  validationError,
  publishLabel,
  mediaBusy,
  videoUploading,
} = editor
const {
  onDragOver,
  onDrop,
  onPaste,
  canAddImages,
  canAddVideo,
  imagesInputRef,
  videoInputRef,
  canAttachVideo,
  canAttachImages,
  canAttachAudio,
  canPoll,
} = files
const {
  emojiOpen,
  mentionShow,
  mentionResults,
  mentionSearching,
  mentionHighlight,
  updateMentions,
} = input
const { settingsSummary, titlePlaceholder, showError, hintText } = labels
const tagWarning = computed(() =>
  !missing.value && !audioFailed.value && !waitingForVideo.value && validationError.value === 'tags'
    ? hintText.value
    : ''
)
const headline = computed(() =>
  articleMode.value || needsCaption.value ? titlePlaceholder.value : t('articleEditor.heading')
)
function switchPost(poll: boolean) {
  articleMode.value = false
  // Переход между вкладками сохраняет варианты ответа. Крестик очищает их.
  pollActive.value = poll
}
function keydown(e: KeyboardEvent) {
  if (input.onMentionKeydown(e)) e.stopPropagation()
}
</script>
<template>
  <component
    :is="page ? SC_Card : OrbitDialog"
    v-bind="page ? {} : { open: true, placement: 'editor', persistent: busy, title }"
    @update:open="!busy && emit('close')"
  >
    <SC_Editor data-draft-guard data-testid="orbit-composer" @dragover="onDragOver" @drop="onDrop">
      <div class="row">
        <AccountSummary :title="name" :mark="userMarkOf(editor.ownAddress)" :image="profile?.i" />
        <TopicLink class="help" topic="post-composer" :aria-label="t('help.contextLink')"
          ><CircleHelp :size="19"
        /></TopicLink>
      </div>
      <div
        v-if="!isEdit && !isRepost"
        class="modes"
        role="group"
        :aria-label="t('postComposer.modeLabel')"
      >
        <OrbitButton
          :variant="!articleMode && !pollActive ? 'primary' : 'ghost'"
          :aria-pressed="!articleMode && !pollActive"
          :disabled="busy || articleUploading || coverBusy"
          @click="switchPost(false)"
          ><PenLine :size="17" />{{ t('postComposer.modePost') }}</OrbitButton
        >
        <OrbitButton
          :variant="articleMode ? 'primary' : 'ghost'"
          :aria-pressed="articleMode"
          :disabled="busy || mediaBusy"
          @click="articleMode = true"
          ><FileText :size="17" />{{ t('postComposer.modeArticle') }}</OrbitButton
        >
        <OrbitButton
          :variant="!articleMode && pollActive ? 'primary' : 'ghost'"
          :aria-pressed="!articleMode && pollActive"
          :disabled="busy || articleUploading || coverBusy"
          @click="switchPost(true)"
          ><ListChecks :size="17" />{{ t('postComposer.pollToggle') }}</OrbitButton
        >
      </div>
      <div class="box" v-else-if="isRepost && source">
        <AccountSummary
          :title="
            source.author?.name || source.author?.address || t('postComposer.repostUnknownAuthor')
          "
          :image="source.author?.avatar"
          :detail="
            source.caption ||
            source.title ||
            source.message ||
            (typeof source.content === 'string' ? source.content : '')
          "
        />
        <img
          v-if="!imageBlocked && safeHttpImageUrl(source.images?.[0])"
          :src="safeHttpImageUrl(source.images?.[0])!"
          referrerpolicy="no-referrer"
          :alt="t('postComposer.imageAlt')"
        />
      </div>
      <div v-if="publishedPoll" class="box">
        <strong>{{ publishedPoll.title }}</strong
        ><span v-for="(item, i) in publishedPoll.options" :key="i">{{ item }}</span>
      </div>
      <PollFields v-if="canPoll && pollActive" :editor="editor" />
      <input
        v-if="!articleMode && (needsCaption || caption)"
        class="headline"
        :value="caption"
        :placeholder="headline"
        :aria-label="headline"
        :disabled="submitting"
        @input="editor.onCaptionInput(($event.target as HTMLInputElement).value)"
      />
      <ArticleEditor
        v-if="articleMode"
        :model-value="articleContent"
        v-model:caption="caption"
        v-model:cover="articleCover"
        @processing="coverBusy = $event"
        :disabled="submitting"
        @escape="!busy && !page && emit('close')"
        @update:model-value="editor.onArticleChange"
        @uploading="editor.setArticleUploading"
      />
      <template v-else>
        <textarea
          ref="textareaRef"
          rows="3"
          dir="auto"
          :value="message"
          :placeholder="t(isRepost ? 'postComposer.repostPlaceholder' : 'postComposer.placeholder')"
          :aria-label="t(isRepost ? 'postComposer.repostPlaceholder' : 'postComposer.placeholder')"
          :disabled="submitting"
          @input="input.onComposerInput"
          @paste="onPaste"
          @keydown="keydown"
          @keyup="!['Escape', 'Enter', 'Tab'].includes($event.key) && updateMentions()"
          @click="updateMentions"
          @blur="input.onComposerBlur"
        />
        <div
          v-if="mentionShow"
          v-field-list="{ anchor: input.getTextareaEl(), active: mentionHighlight }"
          class="suggest"
          @mousedown.prevent
        >
          <button
            type="button"
            v-for="(user, index) in mentionResults"
            :key="user.address"
            :data-active="index === mentionHighlight"
            tabindex="-1"
            @click="input.selectMention(user)"
          >
            <AccountSummary :title="user.name || user.address" :image="user.avatar" />
          </button>
          <small v-if="!mentionResults.length && mentionSearching">{{
            t('postComposer.mentionSearching')
          }}</small>
        </div>
        <SC_Links v-if="parsedVideo.kind && !hasUploadedVideo && !isAudioPost">
          <small v-if="parsedVideo.embedUrl && mediaBlocked">{{
            t('torMedia.embedBlocked')
          }}</small>
          <iframe
            v-else-if="parsedVideo.embedUrl"
            :src="parsedVideo.embedUrl"
            :title="t('postComposer.videoPreview')"
            loading="lazy"
            allowfullscreen
            referrerpolicy="strict-origin-when-cross-origin"
          />
          <span v-else>{{
            t(
              parsedVideo.kind === 'audio'
                ? 'postComposer.audioAttached'
                : 'postComposer.videoAttached'
            )
          }}</span>
        </SC_Links>
        <div v-else-if="linkPreviewUrl" class="link row">
          <LinkCard :key="linkPreviewUrl" :url="linkPreviewUrl" first fallback />
          <OrbitButton
            variant="soft"
            :icon-label="t('linkPreview.remove')"
            :disabled="submitting"
            @click="editor.dismissLinkPreview"
            ><X :size="17"
          /></OrbitButton>
        </div>
        <VideoPanel v-if="canAttachVideo" ref="videoRef" :editor="editor" />
        <AudioList
          v-if="canAttachAudio && isAudioPost"
          :editor="editor"
          @add="files.addAudioFiles"
        />
        <Photos
          v-if="canAttachImages && images.length"
          :images="images"
          :full="imagesFull"
          :disabled="submitting"
          @add="editor.addImageFiles"
          @edit="files.onEditImage"
          @move="editor.moveImage"
          @remove="editor.removeImage"
          @rotate="editor.rotateImage"
        />
        <div class="row tools">
          <template v-if="canAddImages">
            <OrbitButton
              variant="soft"
              :icon-label="t('postComposer.addImages')"
              :title="t('postComposer.addImages')"
              :disabled="submitting"
              @click="imagesInputRef?.click()"
              ><ImagePlus :size="20"
            /></OrbitButton>
            <input
              ref="imagesInputRef"
              type="file"
              accept="image/*"
              multiple
              hidden
              :disabled="submitting"
              @change="files.onImagesPicked"
            />
          </template>
          <template v-if="canAddVideo">
            <OrbitButton
              variant="soft"
              :icon-label="t('postComposer.videoUpload')"
              :title="t('postComposer.videoUpload')"
              :disabled="submitting"
              @click="videoInputRef?.click()"
              ><Video :size="20"
            /></OrbitButton>
            <input
              ref="videoInputRef"
              type="file"
              :accept="VIDEO_ACCEPT"
              multiple
              hidden
              :disabled="submitting"
              @change="files.onVideoPicked"
            />
          </template>
          <OrbitButton
            variant="soft"
            :icon-label="t('postComposer.emoji')"
            :title="t('postComposer.emoji')"
            :disabled="submitting"
            @click="emojiOpen = true"
            ><Smile :size="20"
          /></OrbitButton>
          <VoiceButton
            :get-element="input.getTextareaEl"
            :language="language"
            :disabled="submitting"
          />
          <EmojiPicker v-if="emojiOpen" v-model:open="emojiOpen" @select="input.insertEmoji" />
        </div>
      </template>
      <TagField
        v-if="!isRepost"
        :tags="tags"
        :full="tagsFull"
        :warning="tagWarning"
        :max="MAX_TAGS"
        v-model:input-value="tagInput"
        :disabled="submitting"
        :language="language"
        @add="editor.addTag"
        @remove="editor.removeTag"
        @backspace="editor.onTagBackspace"
      />
      <OrbitButton
        variant="ghost"
        class="options"
        :aria-expanded="settingsOpen"
        :aria-label="t('postComposer.settingsLabel', { summary: settingsSummary })"
        :disabled="submitting"
        @click="settingsOpen = !settingsOpen"
        ><SlidersHorizontal :size="18" /><span>{{ settingsSummary }}</span
        ><ChevronDown :size="16"
      /></OrbitButton>
      <PostOptions v-if="settingsOpen" :editor="editor" />
      <small v-if="missing" role="alert">{{ t('postCard.repostDeleted') }}</small>
      <small
        v-else-if="hintText && !tagWarning"
        role="status"
        :data-error="showError || audioFailed"
        >{{ hintText }}</small
      >
      <Confirmation
        v-if="clearing"
        :question="{
          title: t('postComposer.resetConfirmTitle'),
          content: t('postComposer.resetConfirmText'),
          okText: t('postComposer.reset'),
          cancelText: t('common.cancel'),
          danger: true,
          onOk: editor.reset,
        }"
        @close="clearing = false"
      />
      <SC_Actions :data-modal="!page">
        <OrbitButton v-if="waitingForVideo" variant="ghost" @click="editor.cancelWaiting">{{
          t('postComposer.cancelWaiting')
        }}</OrbitButton>
        <OrbitButton
          v-else-if="canReset && !videoUploading && !articleUploading"
          variant="ghost"
          @click="clearing = true"
          ><Trash2 :size="16" />{{ t('postComposer.reset') }}</OrbitButton
        >
        <OrbitButton :busy="busy" :disabled="!canPublish || missing" @click="publish"
          ><Send v-if="!busy" :size="17" />{{ publishLabel }}</OrbitButton
        >
      </SC_Actions>
    </SC_Editor>
  </component>
</template>
