import { useMarketI18n as useI18n } from '../i18n'
import { useSessionStore } from '../stores/session'
import { showToast } from '../ui/toast'

export function useBastyonProfile() {
  const session = useSessionStore()
  const { t } = useI18n()
  const failed = () => showToast(t('system.profileFailed'), { kind: 'error' })

  return async function openProfile(address: string, name?: string | null): Promise<void> {
    const open = session.sdk?.open.profile
    if (!open) {
      failed()
      return
    }
    if (name) {
      try {
        await open('username', name)
        return
      } catch {
        // Older hosts only recognize an address.
      }
    }
    await open('address', address).catch(failed)
  }
}
