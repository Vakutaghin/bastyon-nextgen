import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMessengerStore } from '@/features/messenger/store'
import { useGroupMembers, type GroupMemberView } from '@/features/messenger/room/use-group-members'

export function useGroupInfo() {
  /** Поиск по участникам — когда списком уже неудобно. */
  const SEARCH_FROM = 8

  const { t } = useI18n()
  const store = useMessengerStore()

  const dialog = computed(() => store.dialogs.find((d) => d.id === store.groupInfoChatId) ?? null)
  const roomId = computed(() => (dialog.value?.group ? dialog.value.id : null))
  const { members, loaded, ignoreBusy, toggleIgnored } = useGroupMembers(roomId)

  const memberCount = computed(() =>
    loaded.value ? members.value.length : (dialog.value?.group?.memberCount ?? 0)
  )

  const query = ref('')
  watch(roomId, () => {
    query.value = ''
  })

  const shown = computed(() => {
    const q = query.value.trim().toLowerCase()
    if (!q) return members.value
    return members.value.filter(
      (m) => m.name.toLowerCase().includes(q) || m.address?.toLowerCase().includes(q)
    )
  })

  function memberSub(m: GroupMemberView): string {
    const parts: string[] = []
    if (m.role) parts.push(t(`messenger.group.${m.role}`))
    if (m.membership === 'invite') parts.push(t('messenger.group.invited'))
    return parts.join(' · ')
  }

  function toggleMuted(): void {
    const d = dialog.value
    if (d) void store.setDialogMuted(d.id, !d.muted)
  }

  function leave(): void {
    const d = dialog.value
    if (!d) return
    store.closeGroupInfo()
    store.deleteDialog(d.id)
  }

  function writeTo(address: string): void {
    store.closeGroupInfo()
    void store.openInviteWithAddress(address)
  }

  return {
    store,
    t,
    dialog,
    members,
    loaded,
    ignoreBusy,
    toggleIgnored,
    memberCount,
    query,
    shown,
    memberSub,
    toggleMuted,
    leave,
    writeTo,
    SEARCH_FROM,
  }
}
