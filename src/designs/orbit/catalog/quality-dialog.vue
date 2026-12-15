<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { useOfflineQuality } from '@/features/media/use-offline-quality'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
import { SC_Stream } from '../feed/styled'
const { t } = useI18n()
const { choice, batch, title, rows, starting, freeText, remember, close, pick } =
  useOfflineQuality()
</script>
<template>
  <OrbitDialog :open="!!choice || !!batch" :title="title" @update:open="close">
    <template #context><TopicLink topic="offline-video" /></template>
    <SC_Stream data-testid="offline-quality-sheet">
      <OrbitButton
        v-for="row in rows"
        :key="row.height"
        :data-testid="'offline-quality-' + row.height"
        variant="soft"
        :disabled="starting || !row.fits"
        @click="pick(row.height)"
      >
        {{ row.height ? row.height + 'p' : t('offlineVideo.qualityAudio') }} {{ row.sizeText }}
      </OrbitButton>
      <small v-if="freeText">{{ t('offlineVideo.free', { size: freeText }) }}</small>
      <OrbitSwitch v-model="remember" :label="t('offlineVideo.remember')" />
    </SC_Stream>
  </OrbitDialog>
</template>
