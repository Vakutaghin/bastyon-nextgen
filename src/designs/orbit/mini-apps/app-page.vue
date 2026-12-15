<script setup lang="ts">
import { useMiniAppPage } from '@/features/mini-apps/use-mini-app-page'
import AppFrame from './app-frame.vue'
const { appId, innerPath, resolving } = useMiniAppPage()
</script>
<template>
  <AppFrame :app-id="appId" :inner-path="innerPath" :resolving="resolving" />
</template>
