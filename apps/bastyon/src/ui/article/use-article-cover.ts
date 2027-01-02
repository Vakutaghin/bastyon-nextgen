import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTorMedia } from '@/composables/use-tor-media'
import { MAX_IMAGE_SIZE_BYTES } from '@/features/posts/composer-constants'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { appFetch } from '@/helpers/api/request'
import { fileToBase64, resizeImageBase64 } from '@/helpers/common/resize-image'
import { appToast } from '@/services/toast/app-toast'

export function useArticleCover(
  props: { cover: string; disabled?: boolean },
  change: (image: string) => void,
  processing: (active: boolean) => void
) {
  const { t } = useI18n()
  const { imageBlocked, mediaBlocked } = useTorMedia()
  const file = useTemplateRef<HTMLInputElement>('file')
  const editing = ref('')
  const busy = ref(false)
  const local = computed(() => /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(props.cover))
  const src = computed(() =>
    local.value ? props.cover : imageBlocked.value ? null : safeHttpImageUrl(props.cover)
  )
  const canCrop = computed(() => !!src.value && (local.value || !mediaBlocked.value))
  const controller = new AbortController()
  onBeforeUnmount(() => {
    controller.abort()
    if (busy.value) processing(false)
  })

  async function prepare(input?: File) {
    if (busy.value || props.disabled || (!input && !canCrop.value)) return
    if (!input && local.value) {
      editing.value = props.cover
      return
    }
    const original = props.cover
    busy.value = true
    processing(true)
    try {
      let image: Blob
      if (input) image = input
      else {
        // Для кадрирования уже опубликованной обложки нужен локальный источник canvas.
        const response = await appFetch(src.value!, {
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        })
        if (!response.ok) throw new Error()
        image = await response.blob()
      }
      if (image.size > MAX_IMAGE_SIZE_BYTES) {
        appToast.error({ message: t('postComposer.imageTooLarge') })
        return
      }
      if (!/^image\/(png|jpeg|webp|gif)$/i.test(image.type)) throw new Error()
      const result = await resizeImageBase64(await fileToBase64(image))
      if (controller.signal.aborted || props.disabled || original !== props.cover) return
      if (input) change(result)
      else editing.value = result
    } catch {
      if (!controller.signal.aborted) appToast.error({ message: t('postComposer.imageReadError') })
    } finally {
      busy.value = false
      if (!controller.signal.aborted) processing(false)
    }
  }

  function pick() {
    const input = file.value
    if (!input) return
    const selected = input.files?.[0]
    input.value = ''
    if (selected) void prepare(selected)
  }

  function paste(event: ClipboardEvent | DragEvent) {
    const data = 'clipboardData' in event ? event.clipboardData : event.dataTransfer
    const image = Array.from(data?.files ?? []).find((f) => f.type.startsWith('image/'))
    if (!image) return
    event.preventDefault()
    void prepare(image)
  }

  function apply(image: string) {
    editing.value = ''
    if (!props.disabled) change(image)
  }

  return { src, busy, file, editing, pick, paste, apply, canCrop, crop: () => prepare() }
}
