<script setup lang="ts">
import { useMiniAppPage } from '@/features/mini-apps/use-mini-app-page'
import EmbeddedRoot from '@/integrations/barteron/embedded-root.vue'
import { CloseOutlined } from '@/components/icons'
import {
  SC_ClosePetal,
  SC_ClosePetalLabel,
  SC_ClosePetalIcon,
} from '@/mini-apps/ui/mini-app-frame.styled'
import MiniAppFrame from '@/mini-apps/ui/mini-app-frame.vue'
import { SC_Page } from './mini-app-page.styled'
const {
  t,
  app,
  appId,
  innerPath,
  initializing,
  resolving,
  embedded,
  openWeb,
  invalidMarket,
  showHint,
  broken,
  askClose,
  leave,
} = useMiniAppPage()
</script>
<template>
  <SC_Page>
    <h1 class="visually-hidden">{{ app?.manifest.name || t('miniapps.appFallbackName') }}</h1>
    <EmbeddedRoot v-if="embedded" @web="openWeb" @close="askClose" @broken="broken = $event" />
    <div v-else-if="initializing" role="status">{{ t('miniapps.loading') }}</div>
    <div v-else-if="invalidMarket" role="alert">{{ t('miniapps.appNotFound') }}</div>
    <MiniAppFrame
      v-else
      :key="appId"
      :app-id="appId"
      :inner-path="innerPath"
      :resolving="resolving"
      @broken="broken = $event"
      @leave="leave"
    />
    <!-- Выход в Bastyon — лепесток справа сверху, при любом состоянии: шапку
       приложения страница прячет всегда, и без него из «не найдено» или
       «заблокировано под Tor» выйти было нечем. Первые секунды он раскрыт
       с подписью, потом остаётся «язычок». -->
    <SC_ClosePetal
      type="button"
      :class="{ open: showHint }"
      :title="app ? t('miniapps.closeAppTitle', { name: app.manifest.name }) : t('miniapps.close')"
      data-testid="miniapp-close"
      @click="askClose"
    >
      <SC_ClosePetalIcon>
        <CloseOutlined />
      </SC_ClosePetalIcon>
      <SC_ClosePetalLabel>{{ t('miniapps.close') }}</SC_ClosePetalLabel>
    </SC_ClosePetal>
  </SC_Page>
</template>
