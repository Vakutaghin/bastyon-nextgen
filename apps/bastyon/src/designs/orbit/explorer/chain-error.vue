<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useQueryClient } from '@tanstack/vue-query'
import { useExplorerPreferredNode } from '@/composables/use-explorer-preferred-node'
import OrbitButton from '../controls/orbit-button.vue'
defineProps<{ message: string }>()
const { t } = useI18n()
const client = useQueryClient()
const { preferredNode, clearPreferredNode } = useExplorerPreferredNode()
</script>
<template>
  <div role="alert" class="line">
    {{ message }}
    <OrbitButton variant="soft" @click="client.invalidateQueries({ queryKey: ['explorer'] })">{{
      t('explorerPage.errorRetry')
    }}</OrbitButton>
    <OrbitButton v-if="preferredNode" variant="soft" @click="clearPreferredNode">{{
      t('explorerPage.errorTryAnotherNode')
    }}</OrbitButton>
  </div>
</template>
