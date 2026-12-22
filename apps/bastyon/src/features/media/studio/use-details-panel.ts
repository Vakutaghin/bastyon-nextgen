import { computed, onBeforeUnmount, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DialogOptions } from '@/services/dialog-types'
import type { DetailsTab } from './use-studio'
import { appToast } from '@/services/toast/app-toast'
import { useTorMedia } from '@/composables/use-tor-media'
import { formatSize, formatStudioDateTime } from '@/features/media/studio-format'
import type { ServerVideo } from './use-server-videos'
import { useVideoDetails, type ListChanges, type VideoDetailsDeps } from './use-video-details'
import { useVideoServerToken } from './video-server-token'
export interface DetailsProps {
  video: ServerVideo
  initialTab?: DetailsTab
  /** Пост с роликом отправлен и ждёт блока. */
  publishing?: boolean
  deps?: Partial<VideoDetailsDeps>
}
export interface DetailsEvents {
  (e: 'close'): void
  (e: 'changed', changes: ListChanges): void
  /** Посмотреть ролик — окно плеера поверх этого. */
  (e: 'play'): void
  (e: 'open-post', txid: string): void
  (e: 'create-post'): void
  (e: 'remove'): void
}

export function useDetailsPanel(
  props: DetailsProps,
  emit: DetailsEvents,
  confirm: (options: DialogOptions) => void
) {
  const { t } = useI18n()
  const { mediaBlocked } = useTorMedia()
  const tokenFor = useVideoServerToken()

  const tab = ref<DetailsTab>(props.initialTab ?? 'details')
  /** Статистику грузим, только когда её открыли. */
  const statsOpened = ref(tab.value === 'stats')
  watch(tab, (next) => {
    if (next === 'stats') statsOpened.value = true
  })

  const details = useVideoDetails(toRef(props, 'video'), {
    deps: { token: tokenFor, ...props.deps },
    onChanged: (changes) => emit('changed', changes),
  })
  onBeforeUnmount(() => details.dispose())

  /** Под Tor файл ролика с сервера не открываем: сервер увидел бы адрес. */
  const coverMedia = computed(() => (mediaBlocked.value ? null : details.framesUrl.value))
  const coverNoFrames = computed(() =>
    mediaBlocked.value ? t('videoCover.noFramesTor') : undefined
  )

  const facts = computed(() => {
    const found = details.details.value
    const best = found?.files.find((file) => file.size > 0)
    const quality = found?.files
      .filter((file) => file.height > 0)
      .map((file) => file.label)
      .join(', ')
    return {
      audio: found?.isAudio ?? props.video.isAudio,
      processing: found ? found.stateId === 2 || found.stateId === 3 : props.video.processing,
      duration: found?.duration || props.video.duration || 0,
      uploaded: found?.createdAt ? formatStudioDateTime(Date.parse(found.createdAt)) : '',
      quality: found?.isAudio ? '' : quality || '',
      size: best
        ? best.height
          ? t('mediaStudio.facts.sizeOf', { size: formatSize(best.size), quality: best.label })
          : formatSize(best.size)
        : '',
      views: found?.views ?? props.video.views,
    }
  })

  async function save(): Promise<void> {
    const result = await details.save()
    if (result === 'saved') appToast.success({ message: t('mediaStudio.saved') })
    else if (result === 'coverFailed') appToast.error({ message: t('mediaStudio.coverSaveFailed') })
    else if (result === 'failed') appToast.error({ message: t('mediaStudio.saveFailed') })
  }

  function requestClose(): void {
    if (!details.dirty.value) {
      emit('close')
      return
    }
    confirm({
      title: t('mediaStudio.closeUnsavedTitle'),
      content: t('mediaStudio.closeUnsavedText'),
      okText: t('mediaStudio.closeUnsavedOk'),
      cancelText: t('mediaStudio.closeUnsavedCancel'),
      danger: true,
      okButtonProps: { danger: true },
      onOk: () => emit('close'),
    })
  }
  return {
    t,
    tokenFor,
    tab,
    statsOpened,
    details,
    coverMedia,
    coverNoFrames,
    facts,
    save,
    requestClose,
  }
}
