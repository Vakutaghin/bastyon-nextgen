import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain/store/auth-store'
import type { UploadedComposerVideo } from '@/features/posts/use-composer-video'
import {
  resolveVideoDialog,
  videoDialogAppName,
  type VideoDialogResult,
} from '@/mini-apps/dialogs/video-dialog-controller'

export function useMiniAppVideoDialog() {
  /** Прежний клиент открывал загрузку видео (`isAudio: false`): звук приложению не нужен. */
  const VIDEO_ONLY = 'video/*,.mkv,.mov,.avi,.webm'

  const { t } = useI18n()
  const authStore = useAuthStore()

  const appName = videoDialogAppName.value
  const uploaded = ref<VideoDialogResult | null>(null)
  /** Ролик грузится или обложка ещё уходит на сервер. */
  const busy = ref(false)

  function getAuth() {
    const keyPair = authStore.getKeyPair
    const address = authStore.getUserAddress
    return keyPair && address ? { keyPair, address } : null
  }

  /** Имя ролика на сервере — из имени файла. */
  const noTitle = () => ''

  function onUploaded(video: Pick<UploadedComposerVideo, 'pointer' | 'title'>): void {
    uploaded.value = { link: video.pointer, name: video.title }
  }

  function attach(): void {
    if (uploaded.value && !busy.value) resolveVideoDialog(uploaded.value)
  }

  /** Закрыть без ролика; идущая загрузка прервётся вместе с окном. */
  function close(): void {
    resolveVideoDialog(null)
  }
  return { VIDEO_ONLY, t, appName, uploaded, busy, getAuth, noTitle, onUploaded, attach, close }
}
