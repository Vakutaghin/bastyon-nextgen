import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
export async function shareExplorerLink(targetUrl: string, title: string) {
  if (!targetUrl) return

  // 1. Web Share API (mobile / поддерживаемые браузеры).
  const nav = window.navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>
  }
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title, url: targetUrl })
      return
    } catch (e) {
      // AbortError — пользователь закрыл диалог. NotAllowedError — браузер не разрешил.
      // В обоих случаях падаем в copy-fallback.
      const name = e instanceof Error ? e.name : ''
      if (name === 'AbortError') return // отмена — это не ошибка
    }
  }

  // 2. Fallback — clipboard.
  try {
    await window.navigator.clipboard.writeText(targetUrl)
    appToast.success({ message: t('explorerShared.linkCopied'), description: targetUrl })
  } catch {
    // Адресной строки в приложении для компьютера нет — показываем саму ссылку.
    appToast.error({ message: t('explorerShared.shareFailed'), description: targetUrl })
  }
}
