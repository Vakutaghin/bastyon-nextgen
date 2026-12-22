import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useServicesShelfStore } from '@/mini-apps/store/shelf-store'
import { loadPopularApps } from '@/mini-apps/catalog/popular-apps'
import type { RemoteAppEntry } from '@/mini-apps/registry/remote-registry'
import { useTorStore } from '@/stores/tor-store'

export function useServicesShelf() {
  const shelfStore = useServicesShelfStore()
  const torStore = useTorStore()

  /** `null` — ещё грузится (показываем заготовки той же высоты, лента не прыгает). */
  const apps = ref<RemoteAppEntry[] | null>(null)
  const failed = ref(false)
  const brokenIcons = reactive(new Set<string>())

  // Под Tor на компьютере мини-приложения не открываются, а иконки грузились бы
  // напрямую с чужих сайтов, мимо Tor, — полки нет вовсе. На Android окно ходит
  // через Tor, и полка остаётся.
  const visible = computed(
    () =>
      shelfStore.hidden === false &&
      !torStore.mediaBypassesTor &&
      !failed.value &&
      (apps.value === null || apps.value.length > 0)
  )

  async function ensureLoaded(): Promise<void> {
    if (apps.value !== null || failed.value) return
    try {
      apps.value = await loadPopularApps()
    } catch {
      // Каталог недоступен — полка просто не показывается.
      failed.value = true
    }
  }

  onMounted(() => {
    void shelfStore.load()
  })

  // Грузим, только когда полку покажут: её могут вернуть со страницы «Сервисы»
  // или выключить Tor, пока лента открыта.
  watch(
    () => shelfStore.hidden === false && !torStore.mediaBypassesTor,
    (show) => {
      if (show) void ensureLoaded()
    },
    { immediate: true }
  )

  function initials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('')
  }

  function hide(): void {
    void shelfStore.setHidden(true)
  }
  return { apps, visible, brokenIcons, initials, hide }
}
