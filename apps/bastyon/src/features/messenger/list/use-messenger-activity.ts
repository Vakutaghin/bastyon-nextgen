import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMessengerStore } from '@/features/messenger/store'
import type { MessengerActivity } from '@/features/messenger/lib/messenger-activity'
/** Короткие загрузки (список из кэша и ответ сервера через миг) не мигают значком. */
const SHOW_DELAY_MS = 400
/**
 * Обрыв — дольше: телефон, вернувшись из фона, переподключается сам за
 * полсекунды (MatrixHttpPlugin обрывает опрос на старом соединении).
 */
const RECONNECT_DELAY_MS = 1_500

export function useMessengerActivity(props: { scope: 'list' | 'chat' }) {
  const { t } = useI18n()
  const store = useMessengerStore()

  const activity = computed<MessengerActivity | null>(() =>
    props.scope === 'chat' ? store.chatActivity : store.listActivity
  )

  const shown = ref<MessengerActivity | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null

  watch(
    activity,
    (next) => {
      if (timer) clearTimeout(timer)
      timer = null
      // Уже на экране — меняем подпись сразу; погасло — сразу прячем.
      if (!next || shown.value) {
        shown.value = next
        return
      }
      timer = setTimeout(
        () => {
          timer = null
          shown.value = activity.value
        },
        next === 'reconnecting' ? RECONNECT_DELAY_MS : SHOW_DELAY_MS
      )
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer)
  })

  const label = computed<string>(() => (shown.value ? t(`messenger.activity.${shown.value}`) : ''))
  return { shown, label }
}
