import { barteron } from '@nextgen/barteron/identity'
import { checkJournal, pending } from '@/mini-apps/tx/app-actions'
import { reloadBlocked } from '@/features/navigation/reload-guard'

// Check again on click. Another tab may have started a payment since the error.
export function canRecoverOnWeb(owner: string | null | undefined) {
  if (!navigator.onLine || reloadBlocked()) return false
  if (!owner) return true
  try {
    return !checkJournal(owner).some(
      (action) => action.application === barteron.id && pending(action)
    )
  } catch {
    return false
  }
}
