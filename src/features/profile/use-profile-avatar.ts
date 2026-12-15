import { computed, ref, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { appToast } from '@/services/toast/app-toast'
import { resizeImageBase64, fileToBase64 } from '@/helpers/common/resize-image'

export function useProfileAvatar() {
  const { t } = useI18n()
  const { mediaBlocked } = useTorMedia()
  const image = ref('')
  const picking = ref(false)
  const pendingAvatar = ref(false)
  const avatarPreview = computed(() =>
    pendingAvatar.value ? image.value : mediaBlocked.value ? null : safeHttpImageUrl(image.value)
  )
  let generation = 0
  function resetAvatar(url = '') {
    generation++
    pendingAvatar.value = false
    image.value = url
    picking.value = false
  }
  onScopeDispose(() => {
    generation++
  })

  async function onFileChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const request = ++generation
    picking.value = true
    try {
      if (file.type && !file.type.startsWith('image/')) {
        appToast.error({ message: t('editProfile.errAvatarFormat') })
        return
      }
      let base64: string
      try {
        base64 = await fileToBase64(file)
        // На Android файл из облака бывает без MIME-типа.
        if (!file.type) base64 = base64.replace(/^data:[^;,]*/, 'data:image/jpeg')
      } catch {
        if (request === generation) appToast.error({ message: t('editProfile.errAvatarUpload') })
        return
      }
      if (request !== generation) return
      const preview = await resizeImageBase64(base64, {
        maxWidth: 200,
        maxHeight: 200,
        quality: 0.9,
      })
      if (request === generation) {
        image.value = preview
        pendingAvatar.value = true
      }
    } catch {
      if (request === generation) appToast.error({ message: t('editProfile.errAvatarFormat') })
    } finally {
      if (request === generation) picking.value = false
    }
  }
  return { image, picking, avatarPreview, pendingAvatar, onFileChange, resetAvatar }
}
