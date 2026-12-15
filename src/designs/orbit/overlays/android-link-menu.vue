<script setup lang="ts">
import { layerRoot } from '@/services/layers/layer-root'
import { SC_Menu } from './styled'
import { useAndroidLinkMenu } from '@/features/navigation/use-android-link-menu'
const { t, link, setPanel, copyLink } = useAndroidLinkMenu()
const target = layerRoot()
</script>
<template>
  <Teleport :to="target">
    <SC_Menu v-if="link" :ref="setPanel" role="menu">
      <button type="button" role="menuitem" @click="copyLink">{{ t('messenger.copyLink') }}</button>
    </SC_Menu>
  </Teleport>
</template>
