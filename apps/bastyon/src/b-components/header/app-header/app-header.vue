<template>
  <SC_Header ref="headerRef" data-screen-edge="top">
    <SC_Sections>
      <!-- На планшете меню выезжает поверх ленты, а поиск остаётся в шапке. -->
      <SC_Left v-if="hasDrawerMenu">
        <HeaderLogo :compact="mobile" />
        <SC_HamburgerButton
          :aria-label="t('header.menu')"
          aria-haspopup="dialog"
          :aria-expanded="drawerOpen ? 'true' : 'false'"
          @click="openDrawer"
        >
          <MenuOutlined />
        </SC_HamburgerButton>
        <HeaderHistoryNav v-if="mobile" compact />
      </SC_Left>

      <HeaderLogo v-else />

      <HeaderHistoryNav v-if="!mobile" />
      <HeaderSearch v-if="!mobile" />

      <!-- Значки — в порядке из Настройки → «Шапка и меню». Песочные часы
           не настраиваются: появляются, только когда есть чего ждать, — у
           колокольчика, оба про события, а без него — с краю. -->
      <SC_Right v-hide-zero-width>
        <template v-if="!rightItems.includes('notifications')">
          <HeaderEvents />
          <HeaderDownloads />
        </template>
        <template v-for="id in rightItems" :key="id">
          <HeaderServices v-if="id === 'services'" />
          <HeaderTor v-else-if="id === 'tor'" />
          <HeaderIpfs v-else-if="id === 'ipfs'" />
          <template v-else-if="id === 'notifications'">
            <HeaderEvents />
            <HeaderDownloads />
            <HeaderNotifications />
          </template>
          <HeaderReportBug v-else-if="id === 'reportBug'" />
          <SC_MessengerWrapper
            v-else-if="id === 'messenger' && showMessengerIcon"
            role="button"
            tabindex="0"
            :aria-label="messengerLabel"
            @click="toggleMessenger"
            @keydown.enter.prevent="toggleMessenger"
            @keydown.space.prevent="toggleMessenger"
          >
            <MessageOutlined :style="ICON_SIZE_XL" />
            <SC_UnreadBadge v-if="!isFullScreen && unreadBadge" aria-hidden="true">
              {{ unreadBadge }}
            </SC_UnreadBadge>
          </SC_MessengerWrapper>
          <HeaderThemeToggle v-else-if="id === 'theme'" />
          <HeaderWidthToggle v-else-if="id === 'pageWidth'" />
        </template>

        <SC_DesignButton
          v-if="design"
          type="button"
          :aria-label="designLabel"
          :title="designLabel"
          aria-haspopup="dialog"
          @click="design.request"
        >
          <PanelsTopLeft :size="19" aria-hidden="true" />
          <span>{{ design.target }}</span>
        </SC_DesignButton>
        <HeaderUser />
      </SC_Right>
    </SC_Sections>
  </SC_Header>

  <!-- Шапка уехала вверх — строка состояния телефона остаётся на фоне
       приложения, а не на ленте, проезжающей под её значками. -->
  <SC_StatusBarShield v-if="autohide" />

  <MobileNavDrawer v-if="hasDrawerMenu" :is-open="drawerOpen" @close="closeDrawer" />
</template>

<script setup lang="ts">
import { PanelsTopLeft } from '@lucide/vue'
import { useDesignSwitch } from '@/features/navigation/design-switch'
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { unreadLabel } from '@/helpers/a11y/unread-label'
import { MessageOutlined, MenuOutlined } from '@/components/icons'
import HeaderLogo from '@/b-components/header/header-logo/header-logo.vue'
import HeaderHistoryNav from '@/b-components/header/header-history-nav/header-history-nav.vue'
import HeaderSearch from '@/b-components/header/header-search/header-search.vue'
import HeaderUser from '@/b-components/header/header-user/header-user.vue'
import HeaderEvents from '@/b-components/header/header-events/header-events.vue'
import HeaderDownloads from '@/b-components/header/header-downloads/header-downloads.vue'
import HeaderNotifications from '@/b-components/header/header-notifications/header-notifications.vue'
import HeaderTor from '@/b-components/header/header-tor/header-tor.vue'
import HeaderIpfs from '@/b-components/header/header-ipfs/header-ipfs.vue'
import HeaderReportBug from '@/b-components/header/header-report-bug/header-report-bug.vue'
import HeaderServices from '@/b-components/header/header-services/header-services.vue'
import HeaderThemeToggle from '@/b-components/header/header-theme-toggle/header-theme-toggle.vue'
import HeaderWidthToggle from '@/b-components/header/header-width-toggle/header-width-toggle.vue'
import { MobileNavDrawer } from '@/b-components/mobile-nav-drawer'
import { useMessengerStore } from '@/features/messenger/store'
import { useAuthStore } from '@/blockchain'
import { useViewport } from '@/composables/use-viewport'
import { useHeaderAutohide } from '@/composables/use-header-autohide'
import type { HeaderItemId } from '@/stores/header-layout'
import {
  PHONE_HEADER_ITEMS,
  useHeaderLayout,
} from '@/b-components/header/header-layout/layout-items'
import { ICON_SIZE_XL } from '@/styles/icon-styles'
import { vHideZeroWidth } from './hide-zero-width'
import {
  SC_DesignButton,
  SC_Header,
  SC_Sections,
  SC_Right,
  SC_MessengerWrapper,
  SC_UnreadBadge,
  SC_HamburgerButton,
  SC_Left,
  SC_StatusBarShield,
} from './styled'

const { t } = useI18n()
const { design, label: designLabel } = useDesignSwitch()

const messengerStore = useMessengerStore()
const authStore = useAuthStore()
const { isFullScreen, totalUnreadCount } = storeToRefs(messengerStore)
const { isMobileOrTablet: mobile, shell, hasDrawerMenu } = useViewport()

// Телефон стоя: шапка уезжает при прокрутке вниз. Боком под ней колонка
// разделов, которая без шапки повисла бы с пустотой сверху.
const autohide = computed<boolean>(() => shell.value === 'compact')
const headerRef = ref<HTMLElement | { $el?: HTMLElement } | null>(null)
useHeaderAutohide(() => {
  const r = headerRef.value
  return r instanceof HTMLElement ? r : (r?.$el ?? null)
}, autohide)

const drawerOpen = ref(false)
watch(hasDrawerMenu, closeDrawer)

function toggleMessenger(): void {
  if (!authStore.isUserAuthenticated) return
  messengerStore.isFullScreen = !messengerStore.isFullScreen
}

function openDrawer(): void {
  drawerOpen.value = true
}

function closeDrawer(): void {
  drawerOpen.value = false
}

// Телефону — только то, что помещается в тесную шапку, в том же порядке.
const { headerItems } = useHeaderLayout()
const rightItems = computed<HeaderItemId[]>(() =>
  mobile.value
    ? headerItems.value.filter((id) => PHONE_HEADER_ITEMS.includes(id))
    : headerItems.value
)

/** Иконка чата в хедере — на компьютере, рядом с плавающей кнопкой. На телефоне
 *  и планшете чаты открывает пункт нижней панели, а в тесной шапке второй такой
 *  же вход только отнимал место. */
const showMessengerIcon = computed<boolean>(() => authStore.isUserAuthenticated && !mobile.value)

const unreadBadge = computed<string>(() => {
  const n = totalUnreadCount.value
  if (!n || n <= 0) return ''
  return n > 99 ? '99+' : String(n)
})

/** Название значка с числом непрочитанных: у role=button диктор читает только его. */
const messengerLabel = computed<string>(() =>
  unreadLabel(t('bottomNav.messenger'), isFullScreen.value ? '' : unreadBadge.value)
)
</script>
