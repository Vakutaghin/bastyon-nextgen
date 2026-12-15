/**
 * F1 — справка, как в программах для компьютера: статья про текущий экран
 * (`meta.helpTopic` маршрута, а если экран знает точнее — его `screenTopic`)
 * открывается в боковой панели, а если такой статьи нет — раздел справки. В
 * самой справке F1 ничего не делает.
 */

import { onBeforeUnmount, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import { useAppLockStore } from '@/stores/app-lock-store'
import { useHelpStore } from '@/stores/help-store'

export function useHelpHotkey(enabled: () => boolean): void {
  const route = useRoute()
  const router = useRouter()
  const help = useHelpStore()

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'F1' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return
    if (event.defaultPrevented || !enabled()) return
    // Иначе браузер откроет свою справку.
    event.preventDefault()
    if (help.panelTopic || useAppLockStore().locked) return
    const messenger = useMessengerUiStore()
    if (messenger.isOpen || messenger.isFullScreen) {
      help.openTopic('chats')
      return
    }
    if (route.name === 'help') return
    const topic = help.screenTopic ?? route.meta.helpTopic
    if (topic) help.openTopic(topic)
    else void router.push('/help')
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
