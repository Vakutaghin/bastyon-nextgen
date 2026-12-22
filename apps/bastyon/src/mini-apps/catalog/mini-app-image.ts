import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { barteronIcon, previewBarteron } from '../registry/barteron'

// Allow exactly the asset resolved by Vite. Other paths remain subject to Tor and URL checks.
export function miniAppImage(icon?: string | null, blocked = false) {
  if (previewBarteron && icon === barteronIcon) return barteronIcon
  return blocked ? null : safeHttpImageUrl(icon)
}
