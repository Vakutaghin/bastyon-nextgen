<script setup lang="ts">
import VoiceFormat from '@/ui/mesh-voice/voice-format.vue'
import type { RoutedDraft } from '@/features/messenger/room/use-routed-draft'
import { useI18n } from 'vue-i18n'
import { SC_MeshRouteAction, SC_MeshRouteBar, SC_MeshRouteText } from './mesh-route-bar.styled'

defineProps<{ draft: RoutedDraft }>()
const { t } = useI18n()
</script>
<template>
  <SC_MeshRouteBar
    v-if="draft.counter || draft.canQuote || draft.pending || draft.voice.recording"
    role="status"
    data-testid="route-draft"
  >
    <VoiceFormat
      v-if="draft.options.net === 'lxmf' && !draft.pending && draft.voice.available"
      :model-value="draft.voice.format"
      @update:model-value="draft.selectFormat"
      :disabled="draft.busy || draft.voice.busy || draft.voice.recording"
    />
    <SC_MeshRouteText v-if="draft.counter">{{ draft.counter }}</SC_MeshRouteText>
    <SC_MeshRouteAction v-if="draft.canQuote" type="button" @click="draft.insertQuote">{{
      t('mesh.route.quote')
    }}</SC_MeshRouteAction>
    <template v-if="draft.pending">
      <SC_MeshRouteText>{{ draft.fileLabel }}</SC_MeshRouteText>
      <SC_MeshRouteAction type="button" :disabled="draft.busy" @click="draft.clear">{{
        t('messenger.cancel')
      }}</SC_MeshRouteAction>
    </template>
    <template v-if="draft.voice.recording">
      <SC_MeshRouteAction type="button" @click="draft.voice.stop"
        >{{ t('mesh.route.stop') }} ({{ draft.voice.seconds }})</SC_MeshRouteAction
      >
      <SC_MeshRouteAction type="button" @click="draft.voice.cancel">{{
        t('messenger.cancel')
      }}</SC_MeshRouteAction>
    </template>
  </SC_MeshRouteBar>
</template>
