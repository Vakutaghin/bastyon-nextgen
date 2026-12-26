import { embeddedMarketKey } from './use-chat-launcher'
import { onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUIStore } from '@/stores/ui-store'
import { classifyContentLink } from '@/helpers/common/content-link'
import { openExternal } from '@/helpers/common/open-external'
import { isTauriEnv } from '@/helpers/api/request-tor'
import { useShellEnvironment } from './use-shell-environment'
import { useAccountSwitchReset } from '@/composables/use-account-switch-reset'

/** Вызывается один раз в оболочке основного окна. Встраиваемый пост живет отдельно. */
export function useAppShell() {
  const uiStore = useUIStore()
  const router = useRouter()
  useShellEnvironment()
  provide(embeddedMarketKey, ref(false))
  // Сменили аккаунт — на ленту, страница собирается заново.
  const pageKey = useAccountSwitchReset()

  // Ссылки внутри v-html (посты, комментарии, сообщения) разбирает
  // `classifyContentLink`: меншен и `bastyon://` уходят в router (N15), внешняя
  // ссылка в десктопной сборке — в системный браузер, потому что там
  // `target="_blank"` не работает (V40). Modifier-клик не трогаем.
  function onDocumentClick(e: MouseEvent): void {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return
    }
    const target = e.target as HTMLElement | null
    const link = target?.closest('a') as HTMLAnchorElement | null
    if (!link) return

    const action = classifyContentLink(link.getAttribute('href') ?? '', {
      className: link.getAttribute('class') ?? '',
      isTauri: isTauriEnv(),
      origin: window.location.origin,
    })

    if (action.kind === 'router') {
      e.preventDefault()
      void router.push(action.path)
      return
    }
    if (action.kind === 'external') {
      e.preventDefault()
      void openExternal(action.href)
    }
  }

  onMounted(() => {
    void uiStore.loadLanguage()
    document.addEventListener('click', onDocumentClick)
  })

  onBeforeUnmount(() => {
    document.removeEventListener('click', onDocumentClick)
  })

  return pageKey
}
