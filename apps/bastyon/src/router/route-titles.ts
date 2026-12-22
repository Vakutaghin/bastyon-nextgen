import { watch } from 'vue'
import type { Router } from 'vue-router'
import { setDocumentTitle } from '@/composables/use-document-title'
import { i18n, t } from '@/i18n'

// При смене языка адрес не меняется. Название страницы обновляется и в этом случае.
export function installRouteTitles(router: Router) {
  function refresh() {
    const key = router.currentRoute.value.meta.titleKey
    setDocumentTitle(typeof key === 'string' ? t(key) : null)
  }

  router.afterEach((_, __, failure) => {
    if (!failure) refresh()
  })
  watch(() => i18n.global.locale.value, refresh)
}
