<script setup lang="ts">
import { useSideloadModal } from '@/features/mini-apps/use-sideload-modal'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import TopicLink from '../help/topic-link.vue'
import { SC_Content } from './styled'
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { t, scope, displayName, loading, error, load } = useSideloadModal(props, emit)
</script>
<template>
  <OrbitDialog
    :open="open"
    :title="t('miniapps.sideloadTitle')"
    :persistent="loading"
    @update:open="emit('close')"
  >
    <SC_Content>
      <OrbitField
        v-model="scope"
        :label="t('miniapps.sideloadScopeLabel')"
        :placeholder="t('miniapps.sideloadScopePlaceholder')"
        :disabled="loading"
        @keydown.enter="load"
      />
      <small>{{ t('miniapps.sideloadScopeHint') }} <TopicLink topic="mini-apps-dev" /></small>
      <OrbitField
        v-model="displayName"
        :label="t('miniapps.sideloadNameLabel')"
        :placeholder="t('miniapps.sideloadNamePlaceholder')"
        :disabled="loading"
        @keydown.enter="load"
      />
      <p role="alert" v-if="error">{{ error }}</p>
    </SC_Content>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="loading" @click="emit('close')">{{
        t('miniapps.sideloadCancel')
      }}</OrbitButton>
      <OrbitButton :disabled="!scope.trim()" :busy="loading" @click="load">{{
        t(loading ? 'miniapps.sideloadLoading' : 'miniapps.sideloadLoad')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
