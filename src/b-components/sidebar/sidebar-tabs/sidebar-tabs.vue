<template>
  <div>
    <SC_Tabs :class="{ collapsed }" :aria-label="t('sidebar.navigation')">
      <template v-for="(tab, index) in tabsData" :key="tab.id">
        <SC_TabsDivider v-if="index > 0 && SECTION_STARTS.has(tab.key)" role="separator" />
        <SC_TabsItem
          :active="tab.active && onTabsRoute"
          :disabled="tab.disabled"
          type="button"
          :aria-label="collapsed ? t(tab.labelKey) : undefined"
          :aria-current="tab.active && onTabsRoute ? 'page' : undefined"
          @click="onTabClick(tab)"
        >
          <HomeOutlined v-if="tab.icon === 'HomeOutlined'" />
          <TeamOutlined v-else-if="tab.icon === 'TeamOutlined'" />
          <PlayCircleOutlined v-else-if="tab.icon === 'PlayCircleOutlined'" />
          <SoundOutlined v-else-if="tab.icon === 'SoundOutlined'" />
          <FileTextOutlined v-else-if="tab.icon === 'FileTextOutlined'" />
          <BookOutlined v-else-if="tab.icon === 'BookOutlined'" />
          <CollectionIcon v-else-if="tab.icon === 'CollectionIcon'" />
          <StarOutlined v-else-if="tab.icon === 'StarOutlined'" />
          <MessageOutlined v-else-if="tab.icon === 'MessageOutlined'" />
          <BlockOutlined v-else-if="tab.icon === 'BlockOutlined'" />
          <TrophyOutlined v-else-if="tab.icon === 'TrophyOutlined'" />
          <HelpBookIcon v-else-if="tab.icon === 'HelpBookIcon'" />
          <BugOutlined v-else-if="tab.icon === 'BugOutlined'" />
          <AppstoreOutlined v-else />
          <SC_TabsLabel v-if="!collapsed">{{ t(tab.labelKey) }}</SC_TabsLabel>
        </SC_TabsItem>
      </template>
    </SC_Tabs>

    <!-- Закреплённые миниаппы (favorites) — управляются через звёздочки в каталоге -->
    <SidebarFavorites :collapsed="collapsed" />
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import {
  HomeOutlined,
  TeamOutlined,
  PlayCircleOutlined,
  SoundOutlined,
  FileTextOutlined,
  BookOutlined,
  CollectionIcon,
  StarOutlined,
  MessageOutlined,
  AppstoreOutlined,
  BlockOutlined,
  BugOutlined,
  HelpBookIcon,
  TrophyOutlined,
} from '@/components/icons'
import { isSectionPath, sidebarDestination } from '@/features/navigation/destinations'
import { useFiltersStore } from '@/stores/filters-store'
import { useAuthStore } from '@/blockchain'
import { requireAuth } from '@/composables/use-auth-gate'
import { useHeaderLayout } from '@/b-components/header/header-layout/layout-items'
import type { SidebarItemId } from '@/stores/header-layout'
import SidebarFavorites from './sidebar-favorites.vue'
import { SC_Tabs, SC_TabsDivider, SC_TabsItem, SC_TabsLabel } from './styled'

withDefaults(defineProps<{ collapsed?: boolean }>(), { collapsed: false })
const emit = defineEmits<{ 'tab-changed': [tabId: string | number] }>()

const { t } = useI18n()
const filtersStore = useFiltersStore()
const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()

const { sidebarItems } = useHeaderLayout()

/** Разделы, что показаны, в порядке из «Шапки и панелей». */
const tabsData = computed(() =>
  sidebarItems.value.flatMap((key) => filtersStore.tabs.filter((tab) => tab.key === key))
)

/**
 * Перед «Сервисами» — разделитель: выше разделы ленты, ниже приложения и
 * справка. Сервисы первыми — черта над ними ничего не отделяет.
 */
const SECTION_STARTS = new Set<SidebarItemId>(['miniApps'])

const REPORT_BUG_TAB_ID = 13

// Вкладка подсвечена, только пока открыт её раздел. Мобильное меню видно на
// любой странице, и на кошельке в нём горела «Лента»; на десктопе — на поиске.
const onTabsRoute = computed(() => {
  const path = route.path
  return (
    path === '/' ||
    path === '/miniapps' ||
    path.startsWith('/app/') ||
    path === '/explorer' ||
    path.startsWith('/explorer/') ||
    path === '/help' ||
    path.startsWith('/help/') ||
    path === '/top' ||
    path === '/collections' ||
    isSectionPath(path, '/video') ||
    isSectionPath(path, '/audio')
  )
})

watch(
  () => authStore.isUserAuthenticated,
  (isAuthorized) => filtersStore.updateTabsAvailability(isAuthorized),
  { immediate: true }
)

/**
 * Недоступна гостю только вкладка «Подписки». Нажатие на неё раньше ничего не
 * делало; теперь открывается окно входа, а после входа — сама вкладка.
 */
function onTabClick(tab: { id: string | number; key: SidebarItemId; disabled: boolean }): void {
  if (tab.key === 'reportBug') {
    reportBug()
    return
  }
  if (!tab.disabled) {
    selectTab(tab.id)
    return
  }
  requireAuth(() => {
    filtersStore.updateTabsAvailability(true)
    selectTab(tab.id)
  })
}

watch(
  () => route.path,
  (path) => {
    // Главная — сбрасываем активный таб на «Ленту» (id=1) если ранее был
    // miniapp-таб (id=8), эксплорер (id=9) или справка (id=10). feedMode
    // через query сохраняется отдельно.
    if (path === '/') {
      if ([3, 4, 8, 9, 10, 11, 12].includes(Number(filtersStore.activeTab))) {
        filtersStore.selectTab(1)
      }
      return
    }
    // /miniapps и /app/* — общий таб мини-приложений. Активная подсветка
    // конкретного pinned-аппа (включая Barteron) рендерится отдельно
    // в `sidebar-favorites.vue` по route.path.
    if (path === '/miniapps' || path.startsWith('/app/')) {
      filtersStore.selectTab(8)
      return
    }
    // /explorer и любые вложенные маршруты блок-эксплорера.
    if (path === '/explorer' || path.startsWith('/explorer/')) {
      filtersStore.selectTab(9)
    }
    // Справка и её статьи.
    if (path === '/help' || path.startsWith('/help/')) {
      filtersStore.selectTab(10)
    }
    // Топ аккаунтов.
    if (path === '/top') filtersStore.selectTab(11)
    // Коллекции и плейлисты.
    if (path === '/collections') filtersStore.selectTab(12)
    // Разделы «Видео» и «Аудио».
    if (isSectionPath(path, '/video')) filtersStore.selectTab(3)
    if (isSectionPath(path, '/audio')) filtersStore.selectTab(4)
  },
  { immediate: true }
)

/**
 * `?feedMode=` в адресе — через роутер. Раньше это был
 * `history.replaceState({}, …)` мимо него: пустой объект затирал состояние,
 * которое vue-router держит в history.state для «Назад», а сам роутер про
 * query не знал (N36). router-view без ключа, scrollBehavior нет — смена
 * query страницу не пересоздаёт и не прокручивает.
 */
function updateUrlParam(mode: string | null): void {
  const current = typeof route.query.feedMode === 'string' ? route.query.feedMode : null
  if (current === mode) return

  const query = { ...route.query }
  if (mode === null) delete query.feedMode
  else query.feedMode = mode
  void router.replace({ query })
}

/**
 * «Сообщить об ошибке» — чат с поддержкой на весь экран; вкладка не
 * выбирается. Отчёт уходит от аккаунта: гостю — сперва вход. Меню телефона
 * закрывается по `tab-changed`.
 */
function reportBug(): void {
  emit('tab-changed', REPORT_BUG_TAB_ID)
  requireAuth(() => {
    // Чат поддержки — модуль мессенджера: грузится по нажатию.
    void import('@/b-components/header/header-report-bug/open-support-chat').then((m) =>
      m.openSupportChat()
    )
  })
}

function selectTab(tabId: string | number): void {
  const tab = filtersStore.tabs.find((item) => item.id === tabId)
  if (tab && tab.disabled) return

  filtersStore.selectTab(tabId)
  emit('tab-changed', tabId)

  const target = tab && sidebarDestination(tab.key)
  if (!target) return
  if (target.path === '/' && route.path === '/') {
    updateUrlParam(target.query?.feedMode ?? null)
    return
  }
  // Повторное нажатие в разделе не закрывает статью справки или плейлист.
  if (!isSectionPath(route.path, target.path)) void router.push(target)
}
</script>
