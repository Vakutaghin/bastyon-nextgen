import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAudioCallStore } from '@/features/messenger/store/audio-call-store'

export function useCallHistory(props: { roomId: string }) {
  const { t, locale } = useI18n()
  const calls = useAudioCallStore()
  const history = computed(() => calls.history(props.roomId))
  watch(
    history,
    (entries) => {
      if (entries[0]) calls.markViewed(props.roomId, entries[0].id)
    },
    { immediate: true }
  )
  function stamp(time: number) {
    return new Date(time).toLocaleString(locale.value === 'kr' ? 'ko' : locale.value, {
      year: new Date(time).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  return { t, calls, history, stamp }
}
