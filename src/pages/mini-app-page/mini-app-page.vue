<template>
  <SC_Page>
    <h1 class="visually-hidden">
      {{ appsStore.byId(appId)?.manifest?.name || t('miniapps.appFallbackName') }}
    </h1>
    <MiniAppFrame :resolving="resolving" :app-id="appId" :inner-path="innerPath" />
  </SC_Page>
</template>

<script setup lang="ts">
import MiniAppFrame from '@/mini-apps/ui/mini-app-frame.vue'
import { SC_Page } from './mini-app-page.styled'
import { useMiniAppPage } from '@/features/mini-apps/use-mini-app-page'
const { t, appsStore, appId, innerPath, resolving } = useMiniAppPage()
</script>
