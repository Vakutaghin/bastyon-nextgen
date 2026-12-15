import type { App } from 'vue'
import type { Router } from 'vue-router'
import { i18n } from '@/i18n'
import { designSwitchKey } from '@/features/navigation/design-switch'
import { dialogs } from '@/services/dialogs'
import { appToast } from '@/services/toast/app-toast'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'
import { useVideoUploadsStore } from '@/stores/video-uploads-store'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { usePendingTransactionsStore } from '@/stores/pending-transactions-store'
import { useAppLockStore } from '@/stores/app-lock-store'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { queryClient } from '@/query-client'
import { reloadBlocked } from '@/features/navigation/reload-guard'
import { useMessengerChatStore } from '@/features/messenger/store/messenger-chat-store'
import { useIpfsStore } from '@/stores/ipfs-store'
import { DESIGN_KEY, orbit } from './selection'

// Не сохраняем значения полей или ссылки на закрытые формы.
function trackEdits(app: App) {
  const edited = new WeakSet<Element>()
  function changed(event: Event) {
    if (event.target instanceof Element) edited.add(event.target)
  }
  document.addEventListener('input', changed, true)
  app.onUnmount(() => document.removeEventListener('input', changed, true))
  return () => {
    for (const el of document.querySelectorAll('input, textarea, [contenteditable]')) {
      if (
        !edited.has(el) ||
        el.closest('[data-screen-edge="top"], [role="search"], [data-draft-guard]')
      )
        continue
      if (el instanceof HTMLInputElement) {
        if (['checkbox', 'radio', 'range', 'search'].includes(el.type)) continue
        if (el.value !== el.defaultValue) return true
      } else if (el instanceof HTMLTextAreaElement) {
        if (el.value !== el.defaultValue) return true
      } else if (el.textContent?.trim() || el.querySelector('img,video')) return true
    }
    return false
  }
}

function busy() {
  const calls = useAudioCallStore()
  const offline = useOfflineVideosStore()
  return (
    reloadBlocked() ||
    queryClient.isMutating() ||
    calls.call ||
    useIpfsStore().busy ||
    Object.values(useMessengerChatStore().drafts).some(Boolean) ||
    calls.pendingRoom ||
    calls.recording ||
    calls.dictating ||
    useAppLockStore().locked ||
    useAuthStore().isAuthRestoring ||
    usePendingTransactionsStore().items.length ||
    useVideoUploadsStore().hasUnfinishedJobs() ||
    offline.moving ||
    Array.from(offline.items.values()).some(
      ({ state }) => state.status === 'downloading' || state.status === 'queued'
    )
  )
}

export function installDesignSwitch(app: App, router: Router) {
  const target = orbit ? 'Classic' : 'Orbit'
  const hasEdits = trackEdits(app)
  const { t } = i18n.global
  let open = false
  function blocked() {
    if (!busy() && !hasEdits()) return false
    appToast.warning({ message: t('header.designBusy') })
    return true
  }
  function request() {
    if (open || blocked()) return
    open = true
    const current = router.currentRoute.value
    const epoch = useAuthStore().accountEpoch
    dialogs.confirm({
      title: t('header.switchDesign', { design: target }),
      content: t('header.designReload'),
      okText: t('header.designConfirm'),
      cancelText: t('common.cancel'),
      centered: true,
      maskClosable: true,
      keyboard: true,
      onOk() {
        // За время чтения диалога может поступить звонок или смениться аккаунт.
        if (
          current !== router.currentRoute.value ||
          epoch !== useAuthStore().accountEpoch ||
          blocked()
        )
          return
        try {
          const next = orbit ? 'classic' : 'orbit'
          if (localStorage.getItem(DESIGN_KEY) !== next) localStorage.setItem(DESIGN_KEY, next)
          if (localStorage.getItem(DESIGN_KEY) !== next)
            throw new Error('Design storage unavailable')
        } catch {
          appToast.error({ message: t('header.designError') })
          return
        }
        window.location.reload()
      },
      afterClose() {
        open = false
      },
    })
  }
  app.provide(designSwitchKey, { target, request })
}
