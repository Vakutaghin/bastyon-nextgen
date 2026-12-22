<script setup lang="ts">
import OrbitDialog from '../../overlays/orbit-dialog.vue'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { CircleHelp } from '@lucide/vue'
defineProps<{ text: string }>()
const { t } = useI18n()
const open = ref(false)
</script>
<template>
  <span class="label"
    ><button
      type="button"
      :aria-label="text"
      :title="text"
      aria-haspopup="dialog"
      @click="open = true"
    >
      <CircleHelp :size="16" />
    </button>
  </span>
  <OrbitDialog v-if="open" v-model:open="open" :title="t('explorerPage.tabNetwork')">
    {{ text }}
  </OrbitDialog>
</template>
