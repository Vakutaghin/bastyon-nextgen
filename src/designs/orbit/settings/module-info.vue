<script setup lang="ts">
const props = defineProps<{ module: keyof ModulesUsage }>()
import type { ModulesUsage } from '@/stores/storage-store'
import { useModuleInfo } from '@/features/settings/use-module-info'
const { parts } = useModuleInfo(props)
</script>

<template>
  <small v-if="parts.length" data-testid="module-info">{{ parts.join(' · ') }}</small>
</template>
