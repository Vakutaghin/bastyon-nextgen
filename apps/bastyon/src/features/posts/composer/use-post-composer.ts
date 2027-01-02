import { computed, getCurrentScope, onScopeDispose, ref, watch } from 'vue'
import type { SharePostData } from '@/blockchain/core/actions/post-action'
import { useComposerForm, type UsePostComposerOptions } from './use-composer-form'
import { useComposerDraft } from './use-composer-draft'
import { rememberPostTags } from './recent-post-tags'
import { usePostPayload } from './use-post-payload'
import { UserError, userErrorText } from '@/helpers/common/user-error'
import { useQueryClient } from '@tanstack/vue-query'

import { useAuthStore } from '@/blockchain'
import { appToast } from '@/services/toast/app-toast'
import { haptic } from '@/helpers/common/haptics'
import { ImageUploadError, uploadImages } from '@/services/image-upload-service'
import { t } from '@/i18n'
import { sendPost } from '@/features/posts/post-sender'
import { prefetchFeeUnspents } from '@/blockchain/core/transactions/unspents-manager'
import { trackPendingPost } from '@/features/posts/pending-post'
import { validatePost } from '@/features/posts/validate-post'

export type { UsePostComposerOptions } from './use-composer-form'

export function usePostComposer(options: UsePostComposerOptions = {}) {
  const authStore = useAuthStore()
  const queryClient = useQueryClient()
  // Монеты на комиссию — пока пишется пост: «Опубликовать» их не ждёт.
  prefetchFeeUnspents(authStore.getUserAddress)

  const form = useComposerForm(options)
  const {
    ownAddress,
    isEdit,
    isRepost,
    submitting,
    articleMode,
    articleUploading,
    imagesBusy,
    audios,
    mediaBusy,
    uploadedVideoUrl,
    addTextTags,
    commitTagInput,
    requireLogin,
  } = form
  const post = usePostPayload(form, options.source)
  const draft = useComposerDraft(form)
  let disposed = false
  if (getCurrentScope())
    onScopeDispose(() => {
      disposed = true
    })
  const isCurrent = () =>
    !disposed && authStore.isUserAuthenticated && authStore.getUserAddress === ownAddress
  const validationError = computed(() => validatePost(post.value))
  /** «Опубликовать» нажали, пока видео грузилось: пост уйдёт, когда оно загрузится. */
  const waitingForVideo = ref(false)
  /** Запись не загрузилась: без неё пост не отправляем — повторить или убрать. */
  const audioFailed = computed(() => !articleMode.value && audios.failed.value)
  const cancelWaiting = (): void => {
    waitingForVideo.value = false
  }
  const preparingImages = computed(
    () => articleUploading.value || (articleMode.value ? form.coverBusy.value : imagesBusy.value)
  )
  const canPublish = computed(
    () =>
      !submitting.value &&
      !waitingForVideo.value &&
      !preparingImages.value &&
      !audioFailed.value &&
      validationError.value === null
  )
  /** Лейбл кнопки публикации по режиму. */
  const publishLabel = computed(() => {
    if (isEdit) return t('postComposer.save')
    if (isRepost) return t('postComposer.repostPublish')
    return t('postComposer.publish')
  })

  function reset() {
    cancelWaiting()
    draft.reset()
  }
  function expired(time: number | undefined) {
    if (!time || time * 1000 > Date.now()) return false
    appToast.error({ message: t('postMsg.validation.scheduledInvalid') })
    return true
  }
  const publish = async (): Promise<void> => {
    // Публикация уже идёт: второй вызов дал бы дубль поста.
    if (submitting.value) return
    if (!authStore.isUserAuthenticated) {
      requireLogin()
      return
    }
    // Аккаунт сменили, пока форма была открыта: пост ушёл бы от имени нового
    // (use-account-switch-reset форму закрывает, это — последний рубеж).
    if (!isCurrent()) return

    if (preparingImages.value || expired(form.scheduledTime.value)) return

    // Закоммитить недобитый ввод тега (пользователь не нажал Enter) и хэштег,
    // на котором в тексте остановился курсор.
    addTextTags()
    commitTagInput()

    const error = validationError.value
    if (error) {
      appToast.error({ message: t(`postMsg.validation.${error}`) })
      return
    }
    // Видео ещё грузится или его обложка не на сервере — пост уйдёт сам, когда
    // всё будет готово: второй раз нажимать не нужно.
    if (audioFailed.value) return
    if (mediaBusy.value && !articleMode.value) {
      waitingForVideo.value = true
      return
    }

    submitting.value = true

    const snapshot = post.value
    try {
      // Загружаем картинки (base64 → URL) до сборки транзакции. Главное в
      // сообщении — что делать; коды причин («peertube: peertube_image_token_400»)
      // идут мелкой строкой ниже: по ним видно, где именно не вышло.
      const imageUrls = await uploadImages(snapshot.images ?? []).catch((e: unknown) => {
        console.warn('[post-composer] image upload failed', e)
        throw new UserError(t('postMsg.errImageUpload'), { cause: e })
      })

      // sendPost читает ключ текущего аккаунта. За время загрузки он мог смениться.
      if (!isCurrent() || expired(snapshot.settings?.t)) return
      const finalPost: SharePostData = { ...snapshot, images: imageUrls }
      const txid = await sendPost(finalPost)
      if (!isCurrent()) return

      rememberPostTags(ownAddress, finalPost.language, finalPost.tags ?? [])
      trackPendingPost(finalPost, txid)

      haptic('small')
      appToast.success({ message: t('postMsg.publishSuccess') })
      reset()
      await queryClient.invalidateQueries({ queryKey: ['feed'] })
      if (isCurrent()) options.onPublished?.(txid)
    } catch (e) {
      if (!isCurrent()) return
      const cause = e instanceof Error ? e.cause : undefined
      appToast.error({
        message: userErrorText(e, t('postMsg.errSendFailed')),
        ...(cause instanceof ImageUploadError ? { description: cause.message } : {}),
      })
    } finally {
      submitting.value = false
    }
  }

  // Переход в другой режим не должен публиковать статью по окончании загрузки видео.
  watch(articleMode, cancelWaiting, { flush: 'sync' })
  watch(mediaBusy, (busy) => {
    if (busy || !waitingForVideo.value) return
    waitingForVideo.value = false
    // Загрузка сорвалась или вложение убрали — пост без него не отправляем.
    if (uploadedVideoUrl.value || audios.firstUrl.value) void publish()
  })

  return {
    ...form,
    publishLabel,
    waitingForVideo,
    cancelWaiting,
    audioFailed,
    validationError,
    canPublish,
    canReset: draft.canReset,
    reset,
    publish,
  }
}
export type PostComposer = ReturnType<typeof usePostComposer>
