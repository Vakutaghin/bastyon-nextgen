<template>
  <SC_Overlay v-if="open" @click.self="!loading && emit('close')">
    <SC_Dialog>
      <SC_Title>{{ t('miniapps.sideloadTitle') }} <HelpLink topic="mini-apps-dev" /></SC_Title>

      <SC_Field>
        <SC_Label>{{ t('miniapps.sideloadScopeLabel') }}</SC_Label>
        <SC_Input
          v-model="scope"
          :placeholder="t('miniapps.sideloadScopePlaceholder')"
          :disabled="loading"
          @keydown.enter="load"
        />
        <SC_Hint>{{ t('miniapps.sideloadScopeHint') }}</SC_Hint>
      </SC_Field>

      <SC_Field>
        <SC_Label>{{ t('miniapps.sideloadNameLabel') }}</SC_Label>
        <SC_Input
          v-model="displayName"
          :placeholder="t('miniapps.sideloadNamePlaceholder')"
          :disabled="loading"
          @keydown.enter="load"
        />
      </SC_Field>

      <SC_Error v-if="error">{{ error }}</SC_Error>

      <SC_Actions>
        <SC_Btn type="button" :primary="false" :disabled="loading" @click="emit('close')">
          {{ t('miniapps.sideloadCancel') }}
        </SC_Btn>
        <SC_Btn type="button" :primary="true" :disabled="loading || !scope.trim()" @click="load">
          {{ loading ? t('miniapps.sideloadLoading') : t('miniapps.sideloadLoad') }}
        </SC_Btn>
      </SC_Actions>
    </SC_Dialog>
  </SC_Overlay>
</template>

<script setup lang="ts">
import {
  SC_Overlay,
  SC_Dialog,
  SC_Title,
  SC_Field,
  SC_Label,
  SC_Input,
  SC_Hint,
  SC_Error,
  SC_Actions,
  SC_Btn,
} from './sideload-modal.styled'
import HelpLink from '@/b-components/help/help-link.vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (e: 'close'): void }>()
import { useSideloadModal } from '@/features/mini-apps/use-sideload-modal'
const { t, scope, displayName, loading, error, load } = useSideloadModal(props, emit)
</script>
