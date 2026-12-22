<template>
  <UiPortal v-if="link">
    <div :ref="setPanel">
      <Menu :items="[{ key: 'copy', label: t('messenger.copyLink') }]" @click="copyLink" />
    </div>
  </UiPortal>
</template>

<script setup lang="ts">
import Menu from '@/components/menu'
import UiPortal from '@/components/ui-core/ui-portal.vue'
import { useAndroidLinkMenu } from '@/features/navigation/use-android-link-menu'
const { t, link, setPanel, copyLink } = useAndroidLinkMenu()
</script>
