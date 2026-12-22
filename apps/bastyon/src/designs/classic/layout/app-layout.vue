<template>
  <SC_Application id="application" class="menu-hide">
    <!-- Первая остановка Tab: шапку и левую панель пропустить одним нажатием. -->
    <SC_SkipLink href="#app-content" @click.prevent="focusMainContent()">
      {{ t('a11y.skipToContent') }}
    </SC_SkipLink>
    <SC_Camera id="camera" />
    <StarExplosion />

    <SC_Appcnt id="app-content" :class="{ 'has-bottom-nav': isMobileOrTablet }">
      <AppHeader />
      <router-view :key="pageKey" />
    </SC_Appcnt>

    <BottomNav
      v-if="isMobileOrTablet && !isMarketPreview(router.currentRoute.value.params.appId)"
    />

    <MiniPlayer v-if="!isMarketPreview(router.currentRoute.value.params.appId)" />

    <MessengerWrapper />

    <PostModal />

    <PostComposerModal />

    <WhatsNewModal v-if="!modalStore.authModal.isOpen" />

    <UpdateModal />

    <VoiceModelModal />
  </SC_Application>
</template>

<script setup lang="ts">
import { isMarketPreview } from '@/mini-apps/registry/barteron'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/b-components/header/app-header/app-header.vue'
import MessengerWrapper from '@/b-components/messenger/components/messenger-wrapper/messenger-wrapper.vue'
import PostModal from '@/b-components/content/post-modal/post-modal.vue'
import PostComposerModal from '@/b-components/content/post-composer/post-composer-modal.vue'
import WhatsNewModal from '@/b-components/changelog/whats-new-modal.vue'
import UpdateModal from '@/b-components/app-update/update-modal.vue'
import VoiceModelModal from '@/b-components/voice-input/voice-model-modal.vue'
import { StarExplosion } from '@/b-components/effects/star-explosion'
import BottomNav from '@/b-components/bottom-nav/bottom-nav.vue'
import MiniPlayer from '@/b-components/media/mini-player/mini-player.vue'
import { useAppShell } from '@/composables/use-app-shell'
import { useViewport } from '@/composables/use-viewport'
import { focusMainContent } from '@/helpers/a11y/skip-to-content'
import { SC_Application, SC_Camera, SC_Appcnt, SC_SkipLink } from './styled'

import { useModalStore } from '@/stores/modal-store'
import { getActivePinia } from 'pinia'
import { onScopeDispose } from 'vue'
import { useRouter } from 'vue-router'
import { startNotifications } from '@/features/notifications/start-notifications'

const modalStore = useModalStore()
const { t } = useI18n()
const { isMobileOrTablet } = useViewport()
const pageKey = useAppShell()
const router = useRouter()
onScopeDispose(
  startNotifications(getActivePinia()!, (item, current) => {
    void import('@/features/notifications/open-notification').then((m) => {
      if (current()) void m.openNotification(item, { router, current })
    })
  })
)
</script>
