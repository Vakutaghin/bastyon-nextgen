import { computed, ref } from 'vue'
import { useMediaLibrary } from '@/composables/use-media-library'
import { requireAuth } from '@/composables/use-auth-gate'
import { appToast } from '@/services/toast/app-toast'
import { t } from '@/i18n'

export function usePostBookmark(getId: () => string) {
  const { library } = useMediaLibrary()
  const full = ref(false)
  const isBookmarked = computed(() => !!getId() && library.isFavorite(getId()))
  function toggleBookmark(event: Event) {
    event.preventDefault()
    event.stopPropagation()
    const id = getId()
    if (!id) return
    requireAuth(() => {
      const on = !library.isFavorite(id)
      full.value = !library.setFavorite(id, on) && on
      if (full.value) appToast.warning({ message: t('library.full') })
    })
  }
  return { isBookmarked, toggleBookmark, full }
}
