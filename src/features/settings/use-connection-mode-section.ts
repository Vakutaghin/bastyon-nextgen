import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { connectionRoute } from '@/helpers/api/direct-nodes/connection-route'
import { CONNECTION_MODES as MODES, useConnectionMode } from '@/composables/use-connection-mode'
export function useConnectionModeSection() {
  const { t } = useI18n()
  const { state, torOn, status, setConnectionMode } = useConnectionMode()

  onMounted(() => {
    void connectionRoute().catch(() => {})
  })
  return { t, state, torOn, status, setConnectionMode, MODES }
}
