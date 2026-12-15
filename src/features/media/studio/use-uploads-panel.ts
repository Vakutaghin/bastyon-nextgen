import { computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { bcp47 } from '@/i18n'
import { useVideoUploadsStore, type VideoUploadJob } from '@/stores/video-uploads-store'

export function useUploadsPanel() {
  const { t, locale } = useI18n()
  const store = useVideoUploadsStore()

  const visible = computed(() => store.jobs.length > 0 && !store.dialogOpen && !store.panelHidden)

  const isActive = (job: VideoUploadJob): boolean =>
    job.status === 'compressing' || job.status === 'uploading'

  const headerText = computed(() => {
    if (store.activeJobs.length)
      return t('videoStudio.panelUploading', { count: store.activeJobs.length })
    if (store.jobs.some((job) => job.status === 'error' || job.postStatus === 'error'))
      return t('videoStudio.panelTitle')
    return t('videoStudio.panelDone')
  })

  const percent = (value: number): string =>
    new Intl.NumberFormat(bcp47(locale.value), { style: 'percent' }).format(value / 100)

  function statusOf(job: VideoUploadJob): string {
    if (job.postStatus === 'sending') return t('videoStudio.postSending')
    if (job.postStatus === 'error') return t('videoStudio.postFailed')
    const upload = uploadStatusOf(job)
    // Пост ждёт загрузки — видно и в свёрнутой плашке.
    return job.postStatus === 'waiting' && job.status !== 'error'
      ? `${t('videoStudio.rowWaiting')} · ${upload}`
      : upload
  }

  function uploadStatusOf(job: VideoUploadJob): string {
    switch (job.status) {
      case 'compressing':
        return job.waiting
          ? t('videoStudio.statusQueued')
          : t('videoStudio.statusCompressing', { percent: percent(job.progress) })
      case 'uploading':
        return t('videoStudio.statusUploading', { percent: percent(job.progress) })
      case 'done':
        return t('videoStudio.rowDone')
      default:
        return job.error
    }
  }

  // Веб: закрыть вкладку посреди загрузки — браузер переспросит.
  function onBeforeUnload(event: Event): void {
    if (store.activeJobs.length === 0) return
    event.preventDefault()
    Reflect.set(event, 'returnValue', '')
  }
  onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

  return { t, store, visible, isActive, headerText, statusOf }
}
