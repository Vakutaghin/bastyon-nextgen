import type { UserProfile } from '@/types/rpc-responses/user-get'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'

function legacy(profile: UserProfile) {
  try {
    return JSON.parse(profile.b || '{}') ?? {}
  } catch {
    return {}
  }
}

export function profileCover(profile?: UserProfile | null) {
  if (!profile) return null
  const settings = profile.accSet as { cover?: string } | undefined
  if (settings?.cover) return safeHttpImageUrl(settings.cover)
  const data = legacy(profile)
  return safeHttpImageUrl(data.cover || data.image)
}

export function profileSite(profile: UserProfile): string | null {
  const data = legacy(profile)
  const value = profile.s || data.site || data.url
  if (typeof value !== 'string' || !value.trim()) return null
  const raw = value.trim()
  if (
    /^[a-z][a-z0-9+.-]*:/i.test(raw) &&
    !/^https?:\/\//i.test(raw) &&
    !/^[^/]+:\d+(?:\/|$)/.test(raw)
  )
    return null
  const href = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw
  try {
    const url = new URL(href)
    if (url.username || url.password) return null
    return href
  } catch {
    return null
  }
}
