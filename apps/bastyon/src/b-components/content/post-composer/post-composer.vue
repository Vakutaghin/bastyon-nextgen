<template>
  <SC_Composer data-draft-guard @dragover="onDragOver" @drop="onDrop">
    <!-- Окно поста, как у современных лент: текст без рамки, вложения под ним,
         внизу панель — фото, видео, опрос, эмодзи, голос — и сводка настроек
         «Все · Русский · Сразу», которая раскрывает сами настройки. Статья —
         отдельный вид: крупный заголовок и редактор, как у Medium. -->
    <ComposerRepost v-if="isRepost && repostSource" :source="repostSource" />

    <SC_ModeSwitch
      v-if="!isRepost && !isEdit"
      role="group"
      :aria-label="t('postComposer.modeLabel')"
    >
      <SC_ModeButton
        type="button"
        :class="{ active: !articleMode }"
        :aria-pressed="!articleMode"
        :disabled="submitting || coverBusy || composer.articleUploading.value"
        @click="articleMode = false"
      >
        {{ t('postComposer.modePost') }}
      </SC_ModeButton>
      <SC_ModeButton
        type="button"
        :class="{ active: articleMode }"
        :aria-pressed="articleMode"
        :disabled="submitting"
        @click="articleMode = true"
      >
        {{ t('postComposer.modeArticle') }}
      </SC_ModeButton>
    </SC_ModeSwitch>

    <!-- Заголовок статьи / видео (peertube-видео требует caption; у своего
         видео — уже во время загрузки) -->
    <SC_TitleInput
      v-if="!articleMode && needsCaption"
      :value="caption"
      :placeholder="titlePlaceholder"
      :aria-label="titlePlaceholder"
      :disabled="submitting"
      @input="onCaptionInput(($event.target as HTMLInputElement).value)"
    />

    <!-- Тело статьи -->
    <ComposerArticleEditor
      v-if="articleMode"
      :model-value="articleContent"
      v-model:caption="caption"
      v-model:cover="articleCover"
      @processing="coverBusy = $event"
      :disabled="submitting"
      @update:model-value="onArticleChange"
      @uploading="setArticleUploading"
    />

    <!-- Тело обычного поста -->
    <SC_MentionAnchor v-if="!articleMode">
      <SC_Textarea
        ref="textareaRef"
        :value="message"
        :placeholder="
          isRepost ? t('postComposer.repostPlaceholder') : t('postComposer.placeholder')
        "
        :aria-label="t('postComposer.placeholder')"
        :disabled="submitting"
        @input="onComposerInput"
        @paste="onPaste"
        @keydown="onMentionKeydown"
        @keyup="updateMentions"
        @click="updateMentions"
        @blur="onComposerBlur"
      />

      <SC_MentionDropdown v-if="mentionShow" v-anchored="FIELD_LIST">
        <SC_MentionRow
          v-for="(user, idx) in mentionResults"
          :key="user.address"
          :class="{ active: mentionHighlight === idx }"
          @mousedown.prevent="selectMention(user)"
        >
          <SC_MentionAvatar>
            <img v-if="user.avatar" :src="user.avatar" :alt="user.name || user.address" />
            <span v-else>{{ (user.name || user.address).charAt(0).toUpperCase() }}</span>
          </SC_MentionAvatar>
          <SC_MentionName>{{ user.name || user.address }}</SC_MentionName>
        </SC_MentionRow>
        <SC_MentionStatus v-if="!mentionResults.length && mentionSearching">
          {{ t('postComposer.mentionSearching') }}
        </SC_MentionStatus>
      </SC_MentionDropdown>
    </SC_MentionAnchor>

    <!-- Превью видео по ссылке (youtube/vimeo/peertube), найденной в тексте -->
    <ComposerUrlPreview
      v-if="!articleMode && parsedVideo.kind && !hasUploadedVideo && !isAudioPost"
      :parsed="parsedVideo"
    />
    <LinkPreviewCard
      v-else-if="!articleMode && linkPreviewUrl"
      :url="linkPreviewUrl"
      removable
      fallback
      :disabled="submitting"
      @remove="dismissLinkPreview"
    />

    <!-- Своё видео или аудио: файл → PeerTube → peertube://… в `u` поста.
         Файл выбирают кнопкой панели; здесь — загрузка, обложка, «Убрать». -->
    <ComposerVideo
      v-if="canAttachVideo"
      ref="videoRef"
      hide-pick
      :pointer="uploadedVideoUrl"
      :get-auth="videoAuth"
      :get-title="() => caption"
      :disabled="submitting"
      @uploaded="onVideoUploaded"
      @removed="clearUploadedVideoUrl"
      @uploading="setVideoUploading"
      @auth-required="requireLogin"
    />

    <!-- Записи аудио-поста: одна или несколько (аудиокнига, альбом). -->
    <ComposerAudios
      v-if="canAttachAudio && isAudioPost"
      :items="audioItems"
      :cover="audioCover"
      :full="audioFull"
      :uploading="audioUploading"
      :keep-last="isEdit"
      :disabled="submitting"
      @add="addAudioFiles"
      @remove="audios.remove"
      @retry="audios.retry"
      @rename="audios.rename"
      @move="audios.move"
      @set-cover="audios.setCover"
      @retry-cover="audios.retryCover"
    />

    <!-- Картинки и своё видео в одном посте не живут: в ленте картинки заслонили бы плеер. -->
    <ComposerImages
      v-if="canAttachImages && images.length"
      :images="images"
      :full="imagesFull"
      :disabled="submitting"
      @add="addImageFiles"
      @remove="removeImage"
      @move="moveImage"
      @rotate="rotateImage"
      @edit="onEditImage"
    />

    <!-- Опрос опубликованного поста не меняется: голоса привязаны к вариантам. -->
    <ComposerPoll
      v-if="canPoll"
      :active="pollActive"
      :title="pollTitle"
      :options="pollOptions"
      :disabled="submitting"
      @toggle="togglePoll"
      @update:title="setPollTitle"
      @update-option="setPollOption"
      @add-option="addPollOption"
      @remove-option="removePollOption"
    />

    <ComposerTags
      v-if="!isRepost"
      :tags="tags"
      :full="tagsFull"
      :max="MAX_TAGS"
      :input-value="tagInput"
      :disabled="submitting"
      :language="language"
      @update:input-value="tagInput = $event"
      @add="addTag"
      @remove="removeTag"
      @backspace="onTagBackspace"
    />

    <SC_Divider />

    <SC_Toolbar>
      <SC_ToolGroup v-if="!articleMode">
        <!-- Картинки и своё видео вместе не живут: недоступная кнопка не видна. -->
        <template v-if="canAddImages">
          <SC_ToolButton
            type="button"
            :aria-label="t('postComposer.addImages')"
            :title="t('postComposer.addImages')"
            :disabled="submitting"
            @click="imagesInputRef?.click()"
          >
            <PictureOutlined />
          </SC_ToolButton>
          <input
            ref="imagesInputRef"
            type="file"
            accept="image/*"
            multiple
            hidden
            :aria-label="t('postComposer.addImages')"
            :disabled="submitting"
            @change="onImagesPicked"
          />
        </template>
        <template v-if="canAddVideo">
          <SC_ToolButton
            type="button"
            :aria-label="t('postComposer.videoUpload')"
            :title="t('postComposer.videoUpload')"
            :disabled="submitting"
            @click="videoInputRef?.click()"
          >
            <VideoCameraAddOutlined />
          </SC_ToolButton>
          <input
            ref="videoInputRef"
            type="file"
            :accept="VIDEO_ACCEPT"
            multiple
            hidden
            :aria-label="t('postComposer.videoUpload')"
            :disabled="submitting"
            @change="onVideoPicked"
          />
        </template>
        <SC_ToolButton
          v-if="canPoll"
          type="button"
          :class="{ active: pollActive }"
          :aria-label="t('postComposer.pollToggle')"
          :aria-pressed="pollActive"
          :title="t('postComposer.pollToggle')"
          :disabled="submitting"
          @click="togglePoll(!pollActive)"
        >
          <PollIcon />
        </SC_ToolButton>
        <Popover v-model:open="emojiOpen" trigger="click" placement="topLeft">
          <template #content>
            <CommentEmojiPicker @select="insertEmoji" />
          </template>
          <SC_ToolButton
            type="button"
            :aria-label="t('postComposer.emoji')"
            :title="t('postComposer.emoji')"
            :disabled="submitting"
            @click.stop
          >
            <SmileOutlined />
          </SC_ToolButton>
        </Popover>
        <!-- Голосовой ввод: речь на языке поста, текст — в позицию курсора. -->
        <VoiceInputButton
          :get-element="getTextareaEl"
          :language="language"
          :disabled="submitting"
        />
      </SC_ToolGroup>

      <SC_SettingsChip
        type="button"
        :class="{ open: settingsOpen }"
        :aria-expanded="settingsOpen"
        :aria-label="t('postComposer.settingsLabel', { summary: settingsSummary })"
        :disabled="submitting"
        @click="settingsOpen = !settingsOpen"
      >
        <SettingOutlined />
        <SC_SettingsSummary>{{ settingsSummary }}</SC_SettingsSummary>
        <CaretDownOutlined />
      </SC_SettingsChip>
    </SC_Toolbar>

    <SC_SettingsPanel v-if="settingsOpen">
      <ComposerSettings
        :visibility="visibility"
        :language="language"
        :is-trial="isTrial"
        :paid-available="paidVisibilityAvailable"
        :scheduled-time="scheduledTime"
        :disabled="submitting"
        @update:visibility="visibility = $event"
        @update:language="language = $event"
        @update:scheduled-time="setScheduledTime"
      />
    </SC_SettingsPanel>

    <ComposerFooter :composer="composer" :hint-text="hintText" :show-error="showError" />
  </SC_Composer>
</template>

<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ComposerFooter from './composer-footer.vue'
import Popover from '@/components/popover'
import {
  CaretDownOutlined,
  PictureOutlined,
  PollIcon,
  SettingOutlined,
  SmileOutlined,
  VideoCameraAddOutlined,
} from '@/components/icons'

import { FIELD_LIST, vAnchored } from '@/components/ui-core/anchored'
// Переиспользуем компактный пикер из формы комментария (общий список COMMON_EMOJIS).
import CommentEmojiPicker from '@/b-components/content/post-card/components/post-card-comments/comment-emoji-picker.vue'

// Редактор статьи (TipTap) — отдельным чанком: нужен, только когда пишут статью.
const ComposerArticleEditor = defineAsyncComponent(() => import('./composer-article-editor.vue'))
import ComposerAudios from './composer-audios.vue'
import ComposerImages from './composer-images.vue'
import ComposerPoll from './composer-poll.vue'
import ComposerRepost from './composer-repost.vue'
import ComposerSettings from './composer-settings.vue'
import ComposerTags from './composer-tags.vue'
import ComposerUrlPreview from './composer-url-preview.vue'
import ComposerVideo from './composer-video.vue'
import LinkPreviewCard from '@/b-components/content/link-preview-card/link-preview-card.vue'
import VoiceInputButton from '@/b-components/voice-input/voice-input-button.vue'
import type {
  ComposerMode,
  ComposerSource,
  ComposerSharePrefill,
  ComposerVideoPrefill,
} from '@/features/posts/composer-source'
import {
  SC_Composer,
  SC_Divider,
  SC_MentionAnchor,
  SC_MentionAvatar,
  SC_MentionDropdown,
  SC_MentionName,
  SC_MentionRow,
  SC_MentionStatus,
  SC_ModeButton,
  SC_ModeSwitch,
  SC_SettingsChip,
  SC_SettingsPanel,
  SC_SettingsSummary,
  SC_Textarea,
  SC_TitleInput,
  SC_ToolButton,
  SC_ToolGroup,
  SC_Toolbar,
} from './post-composer.styled'
import { MAX_TAGS, VIDEO_ACCEPT } from '@/features/posts/composer-constants'
import { usePostComposer } from '@/features/posts/composer/use-post-composer'

import { useComposerInput } from '@/features/posts/composer/use-composer-input'
import { useComposerFiles } from '@/features/posts/composer/use-composer-files'
import { useComposerLabels } from '@/features/posts/composer/use-composer-labels'

const props = defineProps<{
  mode?: ComposerMode
  source?: ComposerSource | null
  /** Новый пост с уже загруженным видео (из «Моих видео»). */
  video?: ComposerVideoPrefill | null
  /** Новый пост с готовым текстом и картинками («Поделиться в Bastyon» из приложения). */
  share?: ComposerSharePrefill | null
}>()
const emit = defineEmits<{
  (e: 'published', txid: string): void
  /** Идёт публикация — модалку закрывать нельзя (S29). */
  (e: 'busyChange', busy: boolean): void
}>()

const { t } = useI18n()
const composer = usePostComposer({
  onPublished: (txid) => emit('published', txid),
  mode: props.mode,
  source: props.source,
  video: props.video,
  share: props.share,
})

const {
  isEdit,
  isRepost,
  repostSource,
  message,
  caption,
  tags,
  tagInput,
  submitting,
  images,
  imagesFull,
  visibility,
  language,
  isTrial,
  paidVisibilityAvailable,
  articleMode,
  articleContent,
  articleCover,
  coverBusy,
  parsedVideo,
  needsCaption,
  linkPreviewUrl,
  dismissLinkPreview,
  uploadedVideoUrl,
  clearUploadedVideoUrl,
  waitingForVideo,
  setVideoUploading,
  setArticleUploading,
  hasUploadedVideo,
  audios,
  isAudioPost,
  onVideoUploaded,
  videoAuth,
  requireLogin,
  pollActive,
  pollTitle,
  pollOptions,
  scheduledTime,
  tagsFull,
  onCaptionInput,
  onArticleChange,
  togglePoll,
  setPollTitle,
  setPollOption,
  addPollOption,
  removePollOption,
  setScheduledTime,
  addTag,
  removeTag,
  onTagBackspace,
  addImageFiles,
  removeImage,
  moveImage,
  rotateImage,
} = composer
const {
  canAttachImages,
  canAttachVideo,
  canAttachAudio,
  canPoll,
  canAddImages,
  canAddVideo,
  audioItems,
  audioCover,
  audioFull,
  audioUploading,
  imagesInputRef,
  videoInputRef,
  onImagesPicked,
  onPaste,
  onDragOver,
  onDrop,
  onVideoPicked,
  addAudioFiles,
  onEditImage,
} = useComposerFiles(composer)
const {
  emojiOpen,
  getTextareaEl,
  insertEmoji,
  mentionShow,
  mentionResults,
  mentionSearching,
  mentionHighlight,
  updateMentions,
  selectMention,
  onMentionKeydown,
  onComposerInput,
  onComposerBlur,
} = useComposerInput(composer)
const settingsOpen = ref(false)
const { settingsSummary, titlePlaceholder, showError, hintText } = useComposerLabels(composer)
// Пока идёт публикация, модалку закрывать нельзя: закрытая посреди отправки
// она оставляла черновик, и повторная публикация давала дубль поста (S29).
// Пост ждёт загрузки видео — тоже: закрытое окно прервало бы загрузку, и пост
// не ушёл бы; передумать — «Не публиковать».
watch(
  () => submitting.value || waitingForVideo.value,
  (busy) => emit('busyChange', busy)
)
</script>
