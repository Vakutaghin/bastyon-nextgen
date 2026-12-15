<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { layerRoot } from '@/services/layers/layer-root'
import { toasts, holdToast, releaseToast, closeToast } from '@/services/toast/toast-store'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Toasts } from './styled'
const target = layerRoot()
const { t } = useI18n()
</script>
<template>
  <Teleport :to="target">
    <SC_Toasts v-if="toasts.length">
      <div
        v-for="item in toasts"
        :key="item.key"
        :data-kind="item.type"
        @mouseenter="holdToast(item.key, 'hover')"
        @mouseleave="releaseToast(item.key, 'hover')"
        @focusin="holdToast(item.key, 'focus')"
        @focusout="releaseToast(item.key, 'focus')"
      >
        <component :is="item.onClick ? 'button' : 'span'" @click="item.onClick?.()">
          {{ item.message }}<small v-if="item.description">{{ item.description }}</small>
        </component>
        <OrbitButton
          v-if="item.closable"
          :icon-label="t('common.close')"
          variant="ghost"
          @click="closeToast(item.key)"
          ><X :size="16"
        /></OrbitButton>
      </div>
    </SC_Toasts>
  </Teleport>
</template>
