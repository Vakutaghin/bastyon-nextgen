import { computed, ref, watch } from 'vue'
import type { AccessChoice, AccessIssue } from '@/features/messenger/services/audio-call/access'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'

export function useCallControl(props: { roomId: string }) {
  const calls = useAudioCallStore()
  const mode = computed(() => calls.action(props.roomId))
  const label = computed(() =>
    mode.value === 'request' && calls.peer(props.roomId)?.theirs ? 'renew' : mode.value
  )
  const mine = computed(() => calls.peer(props.roomId)?.mine)
  const saving = computed(() => !!calls.pendingRoom)
  const busy = computed(() => saving.value || !!calls.call || calls.recording)
  const accessOpen = ref(false)
  const issue = ref<AccessIssue>()
  const submitting = ref(false)
  // Согласие могло измениться с другого устройства, пока открыто окно.
  watch([mode, () => props.roomId], ([next, room], [, previous]) => {
    if (next && room === previous && (submitting.value || issue.value)) return
    issue.value = undefined
    accessOpen.value = false
  })

  function showAccess() {
    issue.value = undefined
    accessOpen.value = true
  }
  function primary() {
    if (mode.value === 'dial') {
      if (!busy.value) void calls.dial(props.roomId)
    } else showAccess()
  }
  async function permission(choice: AccessChoice, retry?: AccessIssue['retry']) {
    if (!accessOpen.value || submitting.value || (choice === 'revoke' ? saving.value : busy.value))
      return
    const room = props.roomId
    submitting.value = true
    try {
      const result = retry
        ? await calls.permission(room, choice, retry)
        : await calls.permission(room, choice)
      if (room !== props.roomId) return
      issue.value = result
      if (!result) accessOpen.value = false
    } finally {
      submitting.value = false
    }
  }
  return {
    calls,
    label,
    mode,
    mine,
    saving,
    busy,
    accessOpen,
    issue,
    showAccess,
    primary,
    permission,
  }
}
