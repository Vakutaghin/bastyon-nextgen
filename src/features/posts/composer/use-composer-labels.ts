import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PostComposer } from './use-post-composer'
import { postSettingsSummary } from './post-settings-summary'

export function useComposerLabels(composer: PostComposer) {
  const { t, locale } = useI18n()
  const {
    effectiveVisibility: visibility,
    language,
    scheduledTime,
    articleMode,
    isAudioPost,
    message,
    caption,
    tags,
    tagInput,
    images,
    pollActive,
    uploadedVideoUrl,
    videoUploading,
    articleContent,
    validationError,
    waitingForVideo,
    audioFailed,
  } = composer
  /** «Все · Русский · Сразу» — что сейчас выбрано, одной строкой. */
  const settingsSummary = computed<string>(() =>
    postSettingsSummary(
      {
        visibility: visibility.value,
        language: language.value,
        scheduledTime: scheduledTime.value,
      },
      locale.value
    )
  )
  const titlePlaceholder = computed(() => {
    if (articleMode.value) return t('postComposer.articleTitlePlaceholder')
    return isAudioPost.value
      ? t('postComposer.audioTitlePlaceholder')
      : t('postComposer.videoTitlePlaceholder')
  })

  // Подсказка — почему «Опубликовать» серая, как только в посте что-то есть:
  // раньше её видел только тот, кто написал текст, а ролик с заголовком и без
  // тегов молча не публиковался.
  const hasContent = computed(
    () =>
      message.value.trim().length > 0 ||
      caption.value.trim().length > 0 ||
      tags.value.length > 0 ||
      tagInput.value.trim().length > 0 ||
      images.value.length > 0 ||
      pollActive.value ||
      !!uploadedVideoUrl.value ||
      isAudioPost.value ||
      videoUploading.value ||
      (articleMode.value && !!articleContent.value)
  )
  const showError = computed(() => validationError.value !== null && hasContent.value)
  const hintText = computed(() => {
    if (waitingForVideo.value) {
      return isAudioPost.value
        ? t('postComposer.waitingForAudio')
        : t('postComposer.waitingForVideo')
    }
    if (audioFailed.value) return t('postComposer.audioFailedHint')
    if (
      showError.value &&
      isAudioPost.value &&
      (validationError.value === 'videoCaption' || validationError.value === 'empty')
    )
      return t('postComposer.audioCaptionHint')
    return showError.value ? t(`postMsg.validation.${validationError.value}`) : ''
  })

  return { settingsSummary, titlePlaceholder, showError, hintText }
}
