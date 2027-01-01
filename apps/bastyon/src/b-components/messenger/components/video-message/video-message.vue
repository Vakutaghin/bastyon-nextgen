<template>
  <SC_VideoMessage>
    <SC_VideoFrame
      :ref="observePoster"
      :aspect="aspectRatio"
      :is-local="isLocal"
      :style="frameStyle"
    >
      <!-- 1) Видео ещё не запустили — показываем poster + Play-кнопку -->
      <template v-if="!playerActive">
        <SC_Poster v-if="posterSrc" :src="posterSrc" :alt="alt" loading="lazy" />
        <SC_PosterPlaceholder v-else>🎬</SC_PosterPlaceholder>

        <SC_PlayOverlay
          v-if="!isLoading && !loadError"
          type="button"
          :aria-label="t('chat.play')"
          @click="startPlayback()"
        >
          <SC_PlayIcon />
        </SC_PlayOverlay>

        <SC_Spinner v-if="isLoading" />

        <SC_ErrorBadge v-if="loadError" type="button" @click="retry">
          <span aria-hidden="true">⚠️</span>
          <span>{{ t('chat.loadFailed') }}</span>
          <SC_RetryLink>{{ t('chat.retry') }}</SC_RetryLink>
        </SC_ErrorBadge>

        <SC_DurationBadge v-if="durationLabel">{{ durationLabel }}</SC_DurationBadge>
      </template>

      <!-- 2) Видео грузим/играем — показываем <video> -->
      <SC_Video
        v-else
        :src="resolvedSrc || undefined"
        :poster="posterSrc || undefined"
        controls
        autoplay
        playsinline
        @error="onVideoError"
      />

      <SC_ProgressBadge v-if="uploadProgress != null && uploadProgress < 100">
        {{
          uploadProgress
            ? t('chat.uploading', { progress: uploadProgress })
            : t('messenger.sending')
        }}
      </SC_ProgressBadge>
    </SC_VideoFrame>
  </SC_VideoMessage>
</template>

<script setup lang="ts">
import { useVideoPoster } from '@/features/messenger/room/use-visible-media'
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Message } from '@/features/messenger/types'
import { useMessengerStore } from '@/features/messenger/store'
import { useTorMedia } from '@/composables/use-tor-media'
import {
  SC_VideoMessage,
  SC_VideoFrame,
  SC_Poster,
  SC_PosterPlaceholder,
  SC_Video,
  SC_PlayOverlay,
  SC_PlayIcon,
  SC_Spinner,
  SC_DurationBadge,
  SC_ProgressBadge,
  SC_ErrorBadge,
  SC_RetryLink,
} from './styled'

const props = defineProps<{
  message: Message
}>()

const { t } = useI18n()
const store = useMessengerStore()
const { mediaBlocked } = useTorMedia()

const isLocal = computed(
  () => typeof props.message.url === 'string' && props.message.url.startsWith('blob:')
)
const uploadProgress = computed(() => {
  const p = props.message.info?.uploadProgress
  return typeof p === 'number' ? p : null
})

const w = computed(() => Number(props.message.info?.w) || 0)
const h = computed(() => Number(props.message.info?.h) || 0)

const aspectRatio = computed(() => {
  if (w.value > 0 && h.value > 0) return `${w.value} / ${h.value}`
  return '16 / 9'
})

const frameStyle = computed(() => {
  if (w.value > 0 && h.value > 0) {
    const maxW = Math.min(w.value, 320)
    return { width: `${maxW}px` }
  }
  return {}
})

const alt = computed(() => {
  const name = props.message.info?.name
  return typeof name === 'string' && name ? name : 'video'
})

const { posterSrc, observePoster, durationLabel } = useVideoPoster(props)

const needsDecrypt = computed(() => {
  if (isLocal.value) return false
  return !!props.message.info?.secrets
})

const playerActive = ref(false)
const resolvedSrc = ref<string | null>(null)
const isLoading = ref(false)
const loadError = ref(false)

const startPlayback = async (refresh = false) => {
  if (isLocal.value) {
    resolvedSrc.value = props.message.url || null
    playerActive.value = true
    return
  }
  if (!needsDecrypt.value && !mediaBlocked.value) {
    resolvedSrc.value = props.message.info?.httpUrl || props.message.url || null
    playerActive.value = true
    return
  }
  // Зашифровано — или Tor: видео тянем через matrixFetch (torified) в blob (V21).
  if (resolvedSrc.value) {
    playerActive.value = true
    return
  }
  isLoading.value = true
  loadError.value = false
  try {
    const url = await store.fetchAndDecryptMedia(props.message, 'video/mp4', refresh)
    if (url) {
      resolvedSrc.value = url
      playerActive.value = true
    } else {
      loadError.value = true
    }
  } catch {
    loadError.value = true
  } finally {
    isLoading.value = false
  }
}

const onVideoError = () => {
  loadError.value = true
  playerActive.value = false
}

const retry = () => {
  resolvedSrc.value = null
  loadError.value = false
  void startPlayback(true)
}

watch(
  () => props.message.id,
  () => {
    resolvedSrc.value = null
    loadError.value = false
    playerActive.value = false
  }
)
</script>
