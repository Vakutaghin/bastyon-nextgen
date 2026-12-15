<template>
  <Modal :open="!!choice || !!batch" :width="380" :centered="true" :footer="null" @cancel="close">
    <template #title>{{ title }} <HelpLink topic="offline-video" /></template>
    <SC_SheetBody v-if="choice || batch" data-testid="offline-quality-sheet">
      <SC_QualityRow
        v-for="q in rows"
        :key="q.height"
        type="button"
        :disabled="starting || !q.fits"
        :data-testid="`offline-quality-${q.height}`"
        @click="pick(q.height)"
      >
        <span>{{ q.height ? `${q.height}p` : t('offlineVideo.qualityAudio') }}</span>
        <span class="size">{{ q.sizeText }}</span>
      </SC_QualityRow>
      <SC_SheetFooter>
        <span v-if="freeText">{{ t('offlineVideo.free', { size: freeText }) }}</span>
        <Checkbox v-model:checked="remember">{{ t('offlineVideo.remember') }}</Checkbox>
      </SC_SheetFooter>
    </SC_SheetBody>
  </Modal>
</template>

<script setup lang="ts">
// Лист выбора качества: «480p · 95 МБ», внизу свободное место и «Запомнить» —
// дальше качается сразу запомненное (ближайшее не выше). Для пачки роликов
// (коллекция, плейлист) — то же, размер — сколько займут все.

import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import Checkbox from '@/components/checkbox'
import { SC_QualityRow, SC_SheetBody, SC_SheetFooter } from './offline-video.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useOfflineQuality } from '@/features/media/use-offline-quality'
const { t } = useI18n()
const { choice, batch, title, rows, starting, freeText, remember, close, pick } =
  useOfflineQuality()
</script>
