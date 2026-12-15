<script setup lang="ts">
import { ref } from 'vue'
import { CircleHelp } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { EXPLORER_GLOSSARY, type GlossaryTerm } from '@/features/explorer/explorer-glossary'
const { t } = useI18n()
const expanded = ref(false)
defineProps<{ label: string; term?: GlossaryTerm; hint?: string }>()
</script>
<template>
  <div class="field">
    <span class="label"
      >{{ label }}
      <button
        v-if="term"
        type="button"
        :title="t(EXPLORER_GLOSSARY[term])"
        :aria-label="label"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <CircleHelp :size="15" />
      </button>
    </span>
    <small v-if="term && expanded">{{ t(EXPLORER_GLOSSARY[term]) }}</small>
    <slot />
    <small v-if="hint">{{ hint }}</small>
  </div>
</template>
