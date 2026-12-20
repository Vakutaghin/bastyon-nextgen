import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isMeshDialogId } from '@/mesh/ids'
import { useMessengerStore } from '../store'
import type { Dialog } from '../types'

export function useDialogNotifications(current: () => Dialog | null) {
  const store = useMessengerStore()
  const { t } = useI18n()
  const canSetMentions = computed(() => {
    const d = current()
    return !!d?.group && !d.invite && !isMeshDialogId(d.id)
  })
  const onlyMentions = computed(() => !!current()?.mentionsOnly && !current()?.muted)
  const mentionsLabel = computed(() =>
    t(onlyMentions.value ? 'messenger.notifyAllMessages' : 'messenger.notifyMentions')
  )
  function toggleMentions() {
    const d = current()
    if (d && canSetMentions.value)
      void store.setDialogNotifications(d.id, onlyMentions.value ? 'all' : 'mentions')
  }
  function toggleMuted() {
    const d = current()
    if (d) void store.setDialogNotifications(d.id, d.muted ? 'all' : 'muted')
  }
  return { canSetMentions, onlyMentions, mentionsLabel, toggleMentions, toggleMuted }
}
