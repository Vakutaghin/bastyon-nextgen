<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  AppLayout,
  AppOverlays,
  ToastHost,
  VaultUnlockModal,
  AppLockScreen,
  AppLockConfirmModal,
  SC_FramedNotice,
  SC_FramedLink,
} from '@/design-manager/shell'
import { useHelpHotkey } from '@/composables/use-help-hotkey'
import { useHistoryHotkeys } from '@/composables/use-history-hotkeys'
import { useIpfsLinks } from '@/composables/use-ipfs-links'
import { useOfflineVideosStore } from '@/stores/offline-videos-store'
import { useBackupNudge } from '@/composables/use-backup-nudge'
import { useIpnsRenewal } from '@/composables/use-ipns-renewal'
import { useTrayLabels } from '@/composables/use-tray-labels'
import { useAppBadge } from '@/composables/use-app-badge'
import { publicShareOrigin } from '@/helpers/common/share-origin'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'

const isTauriBuild = import.meta.env.VITE_TAURI === 'true'
const offlineVideos = useOfflineVideosStore()
// Список скачанного и недокачанное — когда запуск уже прошёл.
onMounted(() => {
  setTimeout(() => void offlineVideos.hydrate(), 3000)
})

// Embed-роуты (`/embed/...`, meta.embed) рендерятся БЕЗ chrome (хедер/футер/
// сайдбар/глобальные модалки) — это самостоятельная вьюха для встраивания в iframe.
const { t } = useI18n()
const route = useRoute()
// Пока подгружается первая страница, meta еще пуста. Не запускаем
// восстановление аккаунта, замок и опрос уведомлений даже на один кадр в embed.
const initialEmbed = useRouter().resolve(window.location.pathname).meta.embed === true
const isEmbed = computed(() => (route.matched.length ? route.meta.embed === true : initialEmbed))

/**
 * Приложение во фрейме чужого сайта (S67).
 *
 * `frame-ancestors` браузер читает только из HTTP-заголовка (в meta директива
 * игнорируется), поэтому окончательный запрет framing'а — на деплое. Здесь
 * страховка на клиенте: всё, кроме `/embed/*`, во фрейме не рендерим — иначе
 * чужая страница может показать залогиненный кошелёк и ловить клики поверх.
 */
const isFramed = (() => {
  try {
    return window.top !== window.self
  } catch {
    // Кросс-доменный доступ к window.top бросает — значит мы точно во фрейме.
    return true
  }
})()
const isFramedApp = computed<boolean>(() => isFramed && !isEmbed.value)

const publicAppUrl =
  publicShareOrigin() + (typeof window !== 'undefined' ? window.location.pathname : '')

// F1 — справка по текущему экрану (в embed-вьюхе справки нет).
useHelpHotkey(() => !isEmbed.value)

// Назад и вперёд с клавиатуры и кнопками мыши — там, где движок не делает этого сам.
useHistoryHotkeys(() => !isEmbed.value)

// Перехват кликов по IPFS-ссылкам → открытие в отдельном окне (только в Tauri).
// На embed-роутах выключаем: там нет singleton-модалки IPFS.
useIpfsLinks(() => !isEmbed.value)

// Напоминание о резервной копии 12 слов (раз в 7 дней, пока не проверена).
useBackupNudge(() => !isEmbed.value)

// Постоянные ссылки аккаунта переиздаются, пока приложение открыто.
useIpnsRenewal(() => !isEmbed.value)

// Меню значка в трее — на языке приложения (только десктоп).
if (isTauriBuild) useTrayLabels()

// Непрочитанные сообщения на значке приложения и во вкладке. Во фрейме
// (embed) мессенджера нет.
if (!isEmbed.value) useAppBadge()

// Блок-лист и подписки — как только сессия восстановилась: карточки ленты,
// смонтированные раньше, сами их не запросят. Вход и смену аккаунта ведёт
// auth-store (resetAccountScopedStores).
const authStore = useAuthStore()
watch(
  () => authStore.isAuthenticated,
  (authed) => {
    if (authed && !isEmbed.value) void useUserRelationsStore().init()
  },
  { immediate: true }
)
</script>

<template>
  <!-- Приложение во фрейме чужого сайта не показываем (S67). -->
  <SC_FramedNotice v-if="isFramedApp">
    <p>{{ t('appMsg.framedNotice') }}</p>
    <SC_FramedLink :href="publicAppUrl" target="_top" rel="noopener">
      {{ t('appMsg.framedOpen') }}
    </SC_FramedLink>
  </SC_FramedNotice>

  <!-- Embed: только маршрут, без chrome и глобальных синглтонов. -->
  <router-view v-else-if="isEmbed" />
  <template v-else>
    <AppLayout />
    <AppOverlays />
    <!-- P0-1: разблокировка сейфа (passphrase-режим) — singleton, открывается мостом vault-unlock -->
    <VaultUnlockModal />
    <!-- Замок приложения (пин-код, графический ключ) и подтверждение кодом — singleton, useAppLockStore -->
    <AppLockConfirmModal />
    <AppLockScreen />
  </template>
  <!-- Тосты appToast — и во встраиваемом виде: их зовут и там. -->
  <ToastHost />
</template>
