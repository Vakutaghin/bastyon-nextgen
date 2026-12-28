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
import { reloadBlockReason } from '@/features/navigation/reload-guard'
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

function blockMessage(hasEdits: () => boolean): string | undefined {
  const { t } = i18n.global
  if (useAppLockStore().locked) return t('header.designLocked')
  if (useAuthStore().isAuthRestoring) return t('header.designRestoring')
  const calls = useAudioCallStore()
  if (calls.call || calls.pendingRoom) return t('header.designCall')
  if (calls.recording || calls.dictating) return t('header.designRecording')
  if (Object.values(useMessengerChatStore().drafts).some(Boolean)) return t('header.designDraft')
  if (useVideoUploadsStore().hasUnfinishedJobs()) return t('header.designUpload')
  const offline = useOfflineVideosStore()
  if (
    offline.moving ||
    Array.from(offline.items.values()).some(
      ({ state }) => state.status === 'downloading' || state.status === 'queued'
    )
  )
    return t('header.designDownload')
  if (useIpfsStore().busy) return t('header.designIpfs')
  const reason = reloadBlockReason()
  if (reason === 'operation' || queryClient.isMutating()) return t('header.designOperation')
  if (reason === 'form' || hasEdits()) return t('header.designEdits')

  const pending = usePendingTransactionsStore()
  if (pending.items.length) {
    // Как при открытии песочных часов. Пропущенное подтверждение может
    // прийти после клика. Переход всё равно требует явного согласия.
    void pending.checkWithNode()
    const total = pending.awaitingBlock().length
    if (total) return t('header.designPending', { total })
  }
}

export function installDesignSwitch(app: App, router: Router) {
  const target = orbit ? 'Classic' : 'Orbit'
  const hasEdits = trackEdits(app)
  const { t } = i18n.global
  let open = false
  function blocked() {
    const message = blockMessage(hasEdits)
    const key = 'design-switch-blocked'
    if (!message) {
      appToast.close(key)
      return false
    }
    appToast.warning({ key, message })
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
