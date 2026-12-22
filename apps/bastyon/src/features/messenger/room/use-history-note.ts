import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { formatLongDate } from '@/helpers/common/date-formatter'
import { chatUserName } from '@/features/messenger/helpers'
import type { ChatHistory } from '@/features/messenger/lib/chat-history'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerArchiveStore } from '@/features/messenger/store/messenger-archive-store'

/**
 * Откуда у чата такая история: кто и когда его создал, стёр ли сервер часть
 * переписки, сколько он её хранит, не сломалась ли загрузка. Вверху ленты,
 * когда она долистана до начала, и вместо ленты у пустого чата.
 */
export function useHistoryNote(props: { history: ChatHistory | null | undefined; empty: boolean }) {
  const { t } = useI18n()
  const store = useMessengerStore()
  const archive = useMessengerArchiveStore()

  const DAY_MS = 86_400_000

  function nameOf(matrixId: string): string {
    return chatUserName(matrixId, store.userProfiles)
  }

  function dated(text: string, ts?: number): string {
    return ts ? `${text} · ${formatLongDate(ts)}` : text
  }

  /** Ошибки со своим текстом: подробности под ним не нужны. */
  const KNOWN_ERRORS: Record<string, string> = {
    room_not_found: 'messenger.history.roomMissing',
    timeout: 'messenger.history.slow',
  }

  const errorText = computed<string>(() =>
    t(KNOWN_ERRORS[props.history?.error ?? ''] ?? 'messenger.history.loadFailed')
  )

  const errorDetails = computed<string>(() => {
    const error = props.history?.error
    return error && !KNOWN_ERRORS[error] ? error.slice(0, 200) : ''
  })

  const lines = computed<string[]>(() => {
    const h = props.history
    const out: string[] = []
    if (!h) {
      if (props.empty) out.push(t('messenger.history.empty'))
      return out
    }
    if (h.invitedBy) {
      out.push(dated(t('messenger.history.invitedBy', { name: nameOf(h.invitedBy) }), h.invitedAt))
    } else if (h.createdBy) {
      const mine = h.createdBy === store.currentUser.id
      const text = mine
        ? t('messenger.history.createdByYou')
        : t('messenger.history.createdBy', { name: nameOf(h.createdBy) })
      out.push(dated(text, h.createdAt))
    }
    if (h.purged) {
      out.push(
        h.purgedBefore
          ? t('messenger.history.purgedBefore', { date: formatLongDate(h.purgedBefore) })
          : t('messenger.history.purged')
      )
    }
    if (h.retentionMs) {
      const days = Math.max(1, Math.round(h.retentionMs / DAY_MS))
      out.push(
        t('messenger.history.retention', {
          period: t('messenger.history.retentionDays', { n: days }, days),
        })
      )
    }
    // Копия на устройстве: то, что сервер стирает, остаётся здесь.
    const chatId = store.activeChatId
    if (chatId && archive.isArchived(chatId)) out.push(t('messenger.archive.noteSaving'))
    else if (chatId && archive.hasCopy(chatId)) out.push(t('messenger.archive.noteCopy'))
    if (props.empty && !h.invitedBy) out.push(t('messenger.history.empty'))
    return out
  })
  return { t, lines, errorText, errorDetails }
}
