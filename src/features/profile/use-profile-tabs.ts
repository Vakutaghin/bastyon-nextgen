import { computed } from 'vue'
import { useRoute } from 'vue-router'

export const PROFILE_TABS = ['posts', 'video', 'audio', 'collections'] as const
export type ProfileTab = (typeof PROFILE_TABS)[number]

export function useProfileTab() {
  const route = useRoute()
  return computed<ProfileTab>(() => PROFILE_TABS.find((key) => key === route.query.tab) ?? 'posts')
}
