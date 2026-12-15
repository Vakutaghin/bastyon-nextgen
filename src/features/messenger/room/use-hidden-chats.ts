import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Dialog } from '../types'
import { useMessengerScreenStore } from '../store/messenger-screen-store'
export function useHiddenChats() {
  const screen = useMessengerScreenStore()
  const { t } = useI18n()
  interface Row {
    dialog: Dialog
    reason: string
  }

  function reasonText(dialog: Dialog): string {
    switch (screen.reasonFor(dialog)) {
      case 'person':
        return t('messenger.screen.reasonPerson')
      case 'reputation':
        return t('messenger.screen.reasonReputation', { n: screen.prefs.reputation.below })
      case 'mark':
        return t('messenger.screen.reasonMark')
      default:
        return ''
    }
  }

  /** Сначала чаты с новым, дальше — по свежести. */
  const rows = computed<Row[]>(() =>
    [...screen.hiddenDialogs]
      .sort(
        (a, b) =>
          Number(b.unreadCount > 0) - Number(a.unreadCount > 0) ||
          (b.lastMessage?.timestamp ?? 0) - (a.lastMessage?.timestamp ?? 0)
      )
      .map((dialog) => ({ dialog, reason: reasonText(dialog) }))
  )

  return { rows, screen, t }
}
