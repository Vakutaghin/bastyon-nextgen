import type { Dialog } from '../types'

// Личная метка комнаты, как m.favourite. Упоминания видны только после расшифровки.
export const MENTIONS_TAG = 'com.bastyon.nextgen.mentions'

export function hasMentionsTag(tags: unknown): boolean {
  return (
    !!tags && typeof tags === 'object' && Object.prototype.hasOwnProperty.call(tags, MENTIONS_TAG)
  )
}

export type NotificationMode = 'all' | 'mentions' | 'muted'

export function countsForBadge(dialog: Dialog): boolean {
  if (dialog.muted) return false
  return dialog.mentionsOnly ? !!dialog.unreadMentionId : dialog.unreadCount > 0
}
