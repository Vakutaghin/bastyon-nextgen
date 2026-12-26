import { barteronPin, visibleRemote } from '@/mini-apps/catalog/resolve-visible-apps'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFavoriteMiniAppsStore } from '@/mini-apps/store/favorites-store'

export function usePinnedApps() {
  const router = useRouter()
  const route = useRoute()
  const favStore = useFavoriteMiniAppsStore()

  const items = computed(() => [barteronPin, ...favStore.items.filter(visibleRemote)])

  const brokenIcons = ref(new Set<string>())

  onMounted(() => {
    void favStore.init()
  })

  const isActive = (id: string): boolean => {
    return route.path === `/app/${id}` || route.path.startsWith(`/app/${id}/`)
  }

  const open = (id: string) => {
    void router.push(`/app/${encodeURIComponent(id)}`)
  }

  const initials = (name: string): string =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
  return { items, brokenIcons, isActive, open, initials }
}
