<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { isTauri } from '@/helpers/common/runtime-environment'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { FILE_SIZE_LIMIT_BYTES } from '@/features/messenger/store/messenger-chat-store/use-media-sending'
import { SC_Review } from './styled'

const { t } = useI18n()
const dialog = useTemplateRef<{ showModal: () => void; close: () => void }>('dialog')
const file = shallowRef<File>()
const src = ref('')
const error = ref('')
const progress = ref<number | null>(null)
const desktop = isTauri()
let complete: ((value: File | null) => void) | undefined

function finish(value: File | null) {
  dialog.value?.close()
  if (src.value) URL.revokeObjectURL(src.value)
  file.value = undefined
  src.value = ''
  progress.value = null
  error.value = ''
  complete?.(value)
  complete = undefined
}

async function compress() {
  const input = file.value
  if (!input || progress.value !== null) return
  const job = complete
  progress.value = 0
  error.value = ''
  try {
    const { transcoder } = await import('@/services/video-uploader/transcoder')
    if (file.value !== input) return
    const result = await transcoder.transcode(
      input,
      { resolution: 480, videoBitrate: 800, audioBitrate: 96 },
      (p) => {
        if (file.value === input) progress.value = Math.round(p.progress)
      }
    )
    if (file.value !== input) return
    if (result.blob.size >= input.size || !result.blob.size) {
      error.value = t('messenger.noReduction')
      return
    }
    URL.revokeObjectURL(src.value)
    file.value = new File([result.blob], input.name.replace(/\.[^.]*$/, '') + '.mp4', {
      type: 'video/mp4',
    })
    src.value = URL.createObjectURL(file.value)
  } catch {
    if (file.value === input) error.value = t('videoStudio.compressNeedsFfmpeg')
  } finally {
    if (job === complete) progress.value = null
  }
}

async function review(files: File[]) {
  const picked: File[] = []
  for (const item of files) {
    if (!item.type.startsWith('video/')) {
      picked.push(item)
      continue
    }
    if (!dialog.value || complete) return []
    file.value = item
    src.value = URL.createObjectURL(item)
    const accepted = await new Promise<File | null>((resolve) => {
      complete = resolve
      dialog.value!.showModal()
    })
    if (!accepted) return []
    picked.push(accepted)
  }
  return picked
}
onBeforeUnmount(() => finish(null))
defineExpose({ review })
</script>

<template>
  <Teleport to="body">
    <dialog
      ref="dialog"
      :aria-label="t('messenger.media')"
      @cancel.prevent="finish(null)"
      @keydown.esc.stop.prevent="finish(null)"
    >
      <SC_Review v-if="file">
        <strong>{{ file.name }}</strong>
        <video :src="src" controls playsinline preload="metadata" />
        <span>{{ formatFileSize(file.size) }} / {{ formatFileSize(FILE_SIZE_LIMIT_BYTES) }}</span>
        <small v-if="file.size > FILE_SIZE_LIMIT_BYTES">{{
          t(desktop ? 'messenger.fileTooLargeIpfs' : 'messenger.fileTooLargeDesktop')
        }}</small>
        <button v-if="desktop" :disabled="progress !== null" type="button" @click="compress">
          {{
            progress === null
              ? t('videoStudio.compress')
              : t('videoStudio.statusCompressing', { percent: progress + '%' })
          }}
        </button>
        <small v-if="error" role="alert">{{ error }}</small>
        <div>
          <button type="button" @click="finish(null)">{{ t('messenger.cancel') }}</button>
          <button
            type="button"
            :disabled="progress !== null || file.size > FILE_SIZE_LIMIT_BYTES"
            @click="finish(file)"
          >
            {{ t('messenger.send') }}
          </button>
        </div>
      </SC_Review>
    </dialog>
  </Teleport>
</template>
