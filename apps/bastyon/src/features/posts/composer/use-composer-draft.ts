import { computed, getCurrentScope, onScopeDispose, watch } from 'vue'
import { preventReloadWhile, protectOperation } from '@/features/navigation/reload-guard'
import type { ComposerForm } from './use-composer-form'
import {
  type PostDraftFields,
  readDraft,
  readStoredDraft,
  writeDraft,
  writeDraftFields,
  writeDraftImages,
} from './post-draft'

/** Пауза перед записью черновика в IndexedDB: не писать на каждую букву подписи. */
const DRAFT_SAVE_DELAY_MS = 400

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i])

export function useComposerDraft(form: ComposerForm) {
  const {
    ownAddress: draftAddress,
    locale,
    caption,
    tags,
    visibility,
    language,
    pollActive,
    pollTitle,
    pollOptions,
    scheduledTime,
    articleMode,
    articleContent,
    articleCover,
    uploadedVideoUrl,
    audios,
    dismissedLinkUrl,
    message,
    images,
    mode,
    submitting,
    base64List,
    imagesBusy,
    restorePoll,
    attachUploaded,
    keepsDraft,
    prefillVideo,
    setFromUrls,
    resetPoll,
    resetTags,
    clearImages,
  } = form
  const defaultLanguage = locale.value

  /** Всё, кроме текста и картинок, — как оно ляжет в черновик. */
  const draftFields = computed<PostDraftFields>(() => ({
    caption: caption.value,
    tags: [...tags.value],
    visibility: visibility.value,
    language: language.value,
    poll: { active: pollActive.value, title: pollTitle.value, options: [...pollOptions.value] },
    scheduledTime: scheduledTime.value,
    articleMode: articleMode.value,
    articleContent: articleContent.value,
    videoUrl: uploadedVideoUrl.value,
    audios: audios.uploaded.value,
    dismissedLinkUrl: dismissedLinkUrl.value,
  }))

  /** Поля как у нового поста — хранить нечего. */
  const isEmptyFields = (f: PostDraftFields): boolean =>
    !f.caption.trim() &&
    f.tags.length === 0 &&
    f.visibility === '0' &&
    (!f.language || f.language === defaultLanguage) &&
    !f.poll.active &&
    f.scheduledTime === 0 &&
    !f.articleMode &&
    !f.articleContent?.blocks?.length &&
    !f.videoUrl &&
    !f.audios.length &&
    !f.dismissedLinkUrl

  /** В черновике что-то есть — есть что очищать. */
  const hasDraft = computed(
    () =>
      !!message.value.trim() ||
      !!articleCover.value ||
      images.value.length > 0 ||
      !isEmptyFields(draftFields.value)
  )
  const canReset = computed(
    () =>
      mode === 'create' &&
      hasDraft.value &&
      !submitting.value &&
      !form.coverBusy.value &&
      !form.articleUploading.value
  )

  // Что лежит в IndexedDB сейчас: пишем только разницу.
  let storedFieldsJson = 'null'
  let storedImages: string[] = []
  let storedCover = ''
  // Пока черновик читается, пустая форма не должна затереть сохранённое.
  let restoring = keepsDraft
  let fieldsTimer: ReturnType<typeof setTimeout> | null = null
  let imagesTimer: ReturnType<typeof setTimeout> | null = null

  // При редактировании и репосте автосохранения нет. Сравниваем с оригиналом
  // даже при удалении последней буквы, картинки или тега.
  const initialFields = keepsDraft ? '' : JSON.stringify(draftFields.value)
  const initialText = message.value
  const initialCover = articleCover.value
  const initialImages = [...base64List.value]
  const currentFields = () => (isEmptyFields(draftFields.value) ? null : draftFields.value)
  const failed = new Set<'fields' | 'images'>()
  function persist(part: 'fields' | 'images', write: Promise<void>) {
    void protectOperation(write).then(
      () => failed.delete(part),
      (error: unknown) => {
        failed.add(part)
        console.warn('[post-composer] draft save failed', error)
      }
    )
  }
  preventReloadWhile(() => {
    if (
      submitting.value ||
      imagesBusy.value ||
      form.coverBusy.value ||
      form.articleUploading.value ||
      form.mediaBusy.value ||
      audios.failed.value ||
      form.tagInput.value.trim()
    )
      return true
    if (!keepsDraft) {
      return (
        (mode === 'create' && hasDraft.value) ||
        message.value !== initialText ||
        JSON.stringify(draftFields.value) !== initialFields ||
        articleCover.value !== initialCover ||
        !sameList(base64List.value, initialImages)
      )
    }
    return (
      restoring ||
      failed.size > 0 ||
      readDraft(draftAddress) !== message.value ||
      JSON.stringify(currentFields()) !== storedFieldsJson ||
      articleCover.value !== storedCover ||
      !sameList(base64List.value, storedImages)
    )
  })

  const saveFields = (): void => {
    fieldsTimer = null
    if (restoring) return
    const fields = currentFields()
    const json = JSON.stringify(fields)
    if (json === storedFieldsJson) return
    storedFieldsJson = json
    persist('fields', writeDraftFields(draftAddress, fields))
  }
  const saveImages = (): void => {
    imagesTimer = null
    if (restoring) return
    const list = [...base64List.value]
    if (articleCover.value === storedCover && sameList(list, storedImages)) return
    storedCover = articleCover.value
    storedImages = list
    persist('images', writeDraftImages(draftAddress, list, storedCover))
  }

  const applyDraftFields = (f: PostDraftFields): void => {
    caption.value = f.caption
    tags.value = [...f.tags]
    visibility.value = f.visibility
    language.value = f.language || locale.value
    restorePoll(f.poll)
    // Время, которое уже прошло, не возвращаем: такой пост нода не примет.
    scheduledTime.value = f.scheduledTime > Date.now() / 1000 ? f.scheduledTime : 0
    articleMode.value = f.articleMode
    articleContent.value = f.articleContent
    // Черновик прежней версии хранил звук ссылкой.
    if (f.audios.length) attachUploaded(f.audios[0]!.url, f.audios)
    else if (f.videoUrl) attachUploaded(f.videoUrl)
    dismissedLinkUrl.value = f.dismissedLinkUrl
  }

  // Закрытие или явная очистка отменяет чтение, даже если IndexedDB ответит позже.
  const finishRestore = () => {
    restoring = false
    saveFields()
    saveImages()
  }
  if (keepsDraft) {
    watch(
      draftFields,
      () => {
        if (fieldsTimer) clearTimeout(fieldsTimer)
        fieldsTimer = setTimeout(saveFields, DRAFT_SAVE_DELAY_MS)
      },
      { deep: true }
    )
    watch([base64List, articleCover], () => {
      if (imagesTimer) clearTimeout(imagesTimer)
      imagesTimer = setTimeout(saveImages, DRAFT_SAVE_DELAY_MS)
    })
    // Окно закрыли сразу после правки — дописываем, не дожидаясь паузы. Сверяем
    // всегда: наблюдатель мог ещё не успеть поставить таймер, а записывается
    // только то, что отличается от сохранённого.
    if (getCurrentScope()) {
      onScopeDispose(() => {
        for (const timer of [fieldsTimer, imagesTimer]) if (timer) clearTimeout(timer)
        finishRestore()
      })
    }
    readStoredDraft(draftAddress)
      .then(({ fields, images: savedImages, cover }) => {
        if (!restoring) return
        // Пока черновик читался, человек мог уже что-то поменять — его правки важнее.
        if (fields) {
          storedFieldsJson = JSON.stringify(fields)
          if (isEmptyFields(draftFields.value)) applyDraftFields(fields)
        }
        if (cover) {
          storedCover = cover
          if (!articleCover.value && !form.coverBusy.value) articleCover.value = cover
        }
        if (savedImages.length) {
          storedImages = savedImages
          if (!imagesBusy.value && !images.value.length && !prefillVideo) setFromUrls(savedImages)
        }
      })
      .catch((e: unknown) => console.warn('[post-composer] draft restore failed', e))
      .finally(() => {
        if (restoring) finishRestore()
      })
  }

  /** Стереть черновик в хранилищах (форма очищается отдельно). */
  const clearStoredDraft = (): void => {
    if (!keepsDraft) return
    restoring = false
    writeDraft(draftAddress, '')
    for (const timer of [fieldsTimer, imagesTimer]) if (timer) clearTimeout(timer)
    fieldsTimer = null
    imagesTimer = null
    storedFieldsJson = 'null'
    storedImages = []
    storedCover = ''
    persist('fields', writeDraftFields(draftAddress, null))
    persist('images', writeDraftImages(draftAddress, []))
  }

  const reset = (): void => {
    message.value = ''
    caption.value = ''
    resetTags()
    visibility.value = '0'
    language.value = locale.value
    articleMode.value = false
    articleContent.value = null
    articleCover.value = ''
    resetPoll()
    scheduledTime.value = 0
    uploadedVideoUrl.value = ''
    audios.clear()
    dismissedLinkUrl.value = ''
    clearImages()
    clearStoredDraft()
  }

  return { canReset, reset }
}
