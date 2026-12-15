<template>
  <!-- Окно загрузки, как в творческой студии YouTube: файл выбран — загрузка
       уже идёт, пока человек пишет название, описание и теги. Одна кнопка
       «Опубликовать» — и во время загрузки: пост уйдёт сам, когда ролик
       загрузится. Закрыть окно = свернуть: загрузка продолжается в плашке
       «Загрузки». -->
  <Modal
    :open="store.dialogOpen"
    :title="job ? job.title.trim() || job.fileName : t('videoStudio.title')"
    :footer="null"
    :width="560"
    @cancel="store.closeDialog()"
  >
    <SC_Body v-if="!job">
      <SC_Drop
        :class="{ dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="onDrop"
      >
        <SC_DropIcon><UploadOutlined /></SC_DropIcon>
        <SC_DropTitle>{{ t('videoStudio.dropTitle') }}</SC_DropTitle>
        <SC_Hint>{{ t('videoStudio.dropHint', { max: maxSize }) }}</SC_Hint>
        <SC_PrimaryButton type="button" @click="pick">{{ t('videoStudio.pick') }}</SC_PrimaryButton>
        <input
          ref="fileInput"
          type="file"
          accept="video/*,audio/*"
          hidden
          :aria-label="t('videoStudio.pick')"
          @change="onPicked"
        />
      </SC_Drop>
      <template v-if="desktop">
        <template v-if="compression.available">
          <Checkbox v-model:checked="compress">{{ t('videoStudio.compress') }}</Checkbox>
          <SC_Hint>{{ t('videoStudio.compressHint') }}</SC_Hint>
        </template>
        <!-- Сжимать нечем — модуль сжатия скачивается по кнопке: видео грузят не все. -->
        <SC_Module v-else-if="compression.supported">
          <SC_Hint>{{ t('videoStudio.module.offer', { size: moduleSize }) }}</SC_Hint>
          <template v-if="compression.installing">
            <Progress :percent="compression.percent" :show-info="false" status="active" />
            <SC_ModuleRow>
              <SC_Status role="status">{{
                t('videoStudio.module.downloading', { percent: percent(compression.percent) })
              }}</SC_Status>
              <SC_GhostButton type="button" @click="compression.cancel()">
                {{ t('videoStudio.module.cancel') }}
              </SC_GhostButton>
            </SC_ModuleRow>
          </template>
          <SC_ModuleRow v-else>
            <SC_GhostButton type="button" @click="compression.install()">
              {{ t('videoStudio.module.download') }}
            </SC_GhostButton>
          </SC_ModuleRow>
          <SC_Status v-if="compression.error" class="error" role="alert">{{
            compression.error
          }}</SC_Status>
        </SC_Module>
        <SC_Hint v-else-if="compression.available === false">
          {{ t('videoStudio.compressNeedsFfmpeg') }} {{ getFfmpegMissingInstruction() }}
        </SC_Hint>
      </template>
      <SC_Hint>{{ t('videoStudio.backgroundHint') }}</SC_Hint>
    </SC_Body>

    <SC_Body v-else>
      <SC_FileLine>{{ job.fileName }} · {{ formatFileSize(job.size) }}</SC_FileLine>
      <SC_Field>
        <label for="video-studio-title">{{ t('videoStudio.titleLabel') }}</label>
        <Input
          id="video-studio-title"
          :value="job.title"
          :maxlength="120"
          @update:value="(value: string) => store.setTitle(job!.id, value)"
          @blur="store.commitTitle(job.id)"
        />
        <SC_Hint>{{ t('videoStudio.titleHint') }}</SC_Hint>
      </SC_Field>
      <VideoCoverPicker
        v-if="job.cover && coverFile"
        :key="job.id"
        :media="coverFile"
        :cover="job.cover"
        @pick="(image, source, time) => store.setCover(job!.id, image, source, time)"
        @retry="store.retryCover(job!.id)"
      />
      <Progress v-if="active" :percent="job.progress" :show-info="false" status="active" />
      <SC_Status role="status" :class="{ error: job.status === 'error' }">{{
        statusText
      }}</SC_Status>
      <SC_Hint v-if="job.compressSkipped">{{
        t(`videoStudio.skipped.${job.compressSkipped}`)
      }}</SC_Hint>
      <SC_Hint v-if="active">{{ t('videoStudio.backgroundHint') }}</SC_Hint>

      <!-- Пост к ролику: заголовок — название выше, здесь текст, теги и настройки. -->
      <SC_Field>
        <label for="video-studio-text">{{ t('videoStudio.textLabel') }}</label>
        <TextArea
          id="video-studio-text"
          :value="job.post.message"
          :placeholder="t('videoStudio.textPlaceholder')"
          :auto-size="{ minRows: 3, maxRows: 10 }"
          :disabled="sending"
          @update:value="onText"
          @blur="addTextTags"
        />
      </SC_Field>
      <ComposerTags
        :tags="job.post.tags"
        :full="job.post.tags.length >= MAX_TAGS"
        :max="MAX_TAGS"
        :input-value="job.post.tagInput"
        :disabled="sending"
        :language="job.post.language"
        @update:input-value="(value: string) => store.updatePost(job!.id, { tagInput: value })"
        @add="addTag"
        @remove="removeTag"
        @backspace="removeLastTag"
      />
      <SC_SettingsToggle
        type="button"
        :aria-expanded="settingsOpen"
        :aria-label="t('postComposer.settingsLabel', { summary: settingsSummary })"
        :disabled="sending"
        @click="settingsOpen = !settingsOpen"
      >
        <SettingOutlined />
        <span>{{ settingsSummary }}</span>
        <CaretDownOutlined />
      </SC_SettingsToggle>
      <ComposerSettings
        v-if="settingsOpen"
        :visibility="job.post.visibility"
        :language="job.post.language"
        :is-trial="isTrial"
        :paid-available="paidAvailable"
        :scheduled-time="job.post.scheduledTime"
        :disabled="sending"
        @update:visibility="(value: string) => store.updatePost(job!.id, { visibility: value })"
        @update:language="(value: string) => store.updatePost(job!.id, { language: value })"
        @update:scheduled-time="
          (value: number) => store.updatePost(job!.id, { scheduledTime: value > 1 ? value : 0 })
        "
      />

      <!-- Почему «Опубликовать» серая или что с постом сейчас. -->
      <SC_Status
        v-if="postHint"
        role="status"
        :class="{ error: job.postStatus === 'error' }"
        data-testid="video-post-hint"
        >{{ postHint }}</SC_Status
      >

      <SC_Footer>
        <template v-if="job.status === 'error'">
          <SC_GhostButton type="button" @click="store.dismiss(job.id)">
            {{ t('videoStudio.remove') }}
          </SC_GhostButton>
          <SC_PrimaryButton type="button" @click="store.retry(job.id)">
            {{ t('videoStudio.retry') }}
          </SC_PrimaryButton>
        </template>
        <template v-else-if="job.postStatus === 'waiting'">
          <SC_GhostButton type="button" @click="store.cancelPublish(job.id)">
            {{ t('videoStudio.cancelPublish') }}
          </SC_GhostButton>
          <SC_PrimaryButton type="button" @click="store.closeDialog()">
            {{ t('videoStudio.minimize') }}
          </SC_PrimaryButton>
        </template>
        <template v-else>
          <template v-if="active">
            <SC_GhostButton type="button" @click="store.cancel(job.id)">
              {{ t('videoStudio.cancelUpload') }}
            </SC_GhostButton>
            <SC_GhostButton type="button" @click="store.closeDialog()">
              {{ t('videoStudio.minimize') }}
            </SC_GhostButton>
          </template>
          <SC_GhostButton v-else type="button" :disabled="sending" @click="store.closeDialog()">
            {{ t('videoStudio.saveWithoutPost') }}
          </SC_GhostButton>
          <SC_PrimaryButton type="button" :disabled="!canPublish" @click="publish">
            {{ t('postComposer.publish') }}
          </SC_PrimaryButton>
        </template>
      </SC_Footer>
    </SC_Body>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Input from '@/components/input'
import TextArea from '@/components/textarea'
import Checkbox from '@/components/checkbox'
import Progress from '@/components/progress'
import { CaretDownOutlined, SettingOutlined, UploadOutlined } from '@/components/icons'
import { formatFileSize } from '@/helpers/common/format-file-size'
import ComposerSettings from '@/b-components/content/post-composer/composer-settings.vue'
import ComposerTags from '@/b-components/content/post-composer/composer-tags.vue'
import { MAX_TAGS } from '@/features/posts/composer-constants'
import { getFfmpegMissingInstruction } from '@/features/media/studio/ffmpeg-instruction'
import VideoCoverPicker from './video-cover-picker.vue'
import {
  SC_Body,
  SC_Drop,
  SC_DropIcon,
  SC_DropTitle,
  SC_Hint,
  SC_FileLine,
  SC_Field,
  SC_Status,
  SC_Footer,
  SC_Module,
  SC_ModuleRow,
  SC_PrimaryButton,
  SC_GhostButton,
  SC_SettingsToggle,
} from './upload-dialog.styled'

import { useUploadDialog } from '@/features/media/studio/use-upload-dialog'
const {
  t,
  store,
  job,
  active,
  coverFile,
  sending,
  canPublish,
  postHint,
  settingsOpen,
  settingsSummary,
  isTrial,
  paidAvailable,
  desktop,
  compression,
  compress,
  dragging,
  maxSize,
  moduleSize,
  percent,
  statusText,
  pick,
  onPicked,
  onDrop,
  addTag,
  onText,
  addTextTags,
  removeTag,
  removeLastTag,
  publish,
} = useUploadDialog()
</script>
