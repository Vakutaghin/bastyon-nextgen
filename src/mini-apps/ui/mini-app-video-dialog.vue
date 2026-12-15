<template>
  <!-- Ролик по просьбе мини-приложения (videos.opendialog): тот же блок загрузки,
       что в окне поста, — выбор файла, прогресс, отмена, повтор, обложка.
       «Прикрепить» отдаёт приложению указатель; закрыть окно во время загрузки —
       прервать её. Монтируется только на время запроса (src.vue, v-if). -->
  <Modal
    :open="true"
    :title="t('miniapps.videoTitle', { name: appName })"
    :mask-closable="false"
    :width="520"
    centered
    @cancel="close"
  >
    <SC_Wrap>
      <SC_Lead>{{ t('miniapps.videoLead') }}</SC_Lead>
      <ComposerVideo
        :pointer="uploaded?.link ?? ''"
        :get-auth="getAuth"
        :get-title="noTitle"
        :accept="VIDEO_ONLY"
        :pick-label="t('videoStudio.pick')"
        @uploaded="onUploaded"
        @removed="uploaded = null"
        @uploading="(active: boolean) => (busy = active)"
        @auth-required="close"
      />
    </SC_Wrap>
    <template #footer>
      <Button @click="close">{{ t('miniapps.cancel') }}</Button>
      <Button type="primary" :disabled="!uploaded || busy" @click="attach">
        {{ t('miniapps.videoAttach') }}
      </Button>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Button from '@/components/button'
import ComposerVideo from '@/b-components/content/post-composer/composer-video.vue'
import { SC_Lead, SC_Wrap } from './mini-app-video-dialog.styled'
import { useMiniAppVideoDialog } from '@/features/mini-apps/use-mini-app-video-dialog'
const { VIDEO_ONLY, t, appName, uploaded, busy, getAuth, noTitle, onUploaded, attach, close } =
  useMiniAppVideoDialog()
</script>
