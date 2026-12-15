<template>
  <SC_ModuleDisk v-if="parts.length" data-testid="module-info">{{
    parts.join(' · ')
  }}</SC_ModuleDisk>
</template>

<script setup lang="ts">
import { SC_ModuleDisk } from './compression-module-section.styled'
const props = defineProps<{ module: keyof ModulesUsage }>()
import type { ModulesUsage } from '@/stores/storage-store'
import { useModuleInfo } from '@/features/settings/use-module-info'
const { parts } = useModuleInfo(props)
</script>
