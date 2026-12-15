import { useTemplateRef, onBeforeUnmount, ref, watch } from 'vue'
import type { Editor } from '@tiptap/core'
import { t } from '@/i18n'
import { imageFiles } from './use-composer-files'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { fileToBase64, resizeImageBase64 } from '@/helpers/common/resize-image'
import { ImageUploadError, uploadImage } from '@/services/image-upload-service'

export function useArticleImages(
  getEditor: () => Editor | undefined,
  onUploading: (active: boolean) => void
) {
  let closed = false
  const uploading = ref(0)
  const imageInputRef = useTemplateRef<HTMLInputElement>('imageInputRef')
  watch(() => uploading.value > 0, onUploading)

  onBeforeUnmount(() => {
    closed = true
    if (uploading.value > 0) onUploading(false)
  })
  function onImagesPicked(event: Event): void {
    const input = event.target as HTMLInputElement
    const files = imageFiles(input)
    input.value = ''
    if (files.length) void insertImages(files)
  }

  /** Картинка уходит на сервер и встаёт в статью; `at` — куда её перетащили. */
  async function insertImages(files: File[], at?: number): Promise<void> {
    for (const file of files) {
      uploading.value++
      try {
        const url = await uploadImage(await resizeImageBase64(await fileToBase64(file)))
        const current = getEditor()
        if (closed || !current || current.isDestroyed) return
        const node = { type: 'articleImage', attrs: { src: url } }
        const commands = current.chain().focus()
        if (at === undefined) commands.insertContent(node).run()
        else commands.insertContentAt(at, node).run()
      } catch (e) {
        if (closed) return
        appToast.error({
          message: t('articleEditor.imageFailed'),
          description:
            e instanceof ImageUploadError ? e.message : userErrorText(e, '') || undefined,
        })
      } finally {
        uploading.value--
      }
    }
  }

  return { imageInputRef, uploading, insertImages, onImagesPicked }
}
