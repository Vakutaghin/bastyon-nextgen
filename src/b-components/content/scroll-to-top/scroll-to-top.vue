<template>
  <SC_Anchor>
    <SC_ScrollToTop
      v-if="visible"
      type="button"
      @click="goUp"
      @pointerenter="onPointerEnter"
      @pointerleave="hovered = false"
    >
      <UpOutlined />
      {{ t('postCard.scrollToTop') }}
    </SC_ScrollToTop>
  </SC_Anchor>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { UpOutlined } from '@/components/icons'
import { SC_Anchor, SC_ScrollToTop } from './styled'
import { useScrollToTop } from '@/composables/use-scroll-to-top'

const { t } = useI18n()
const { visible, hovered, onPointerEnter, goUp } = useScrollToTop()
</script>
