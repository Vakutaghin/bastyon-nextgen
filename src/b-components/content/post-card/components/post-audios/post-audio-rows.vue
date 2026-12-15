<template>
  <SC_Rows>
    <li v-for="(row, index) in shown" :key="row.url">
      <SC_Row
        type="button"
        :class="{ current: index === current }"
        :aria-label="rowLabel(index)"
        :aria-current="index === current ? 'true' : undefined"
        data-testid="post-audio-row"
        @click="emit('select', index)"
      >
        <SC_RowIcon aria-hidden="true">
          <PauseIcon v-if="index === current && playing" />
          <PlayIcon v-else-if="index === current" />
          <span v-else class="number">{{ index + 1 }}</span>
        </SC_RowIcon>
        <span class="title">{{ titleOf(index) }}</span>
        <span class="duration">{{ formatDuration(row.duration) }}</span>
      </SC_Row>
    </li>
  </SC_Rows>
  <SC_More v-if="shown.length < audios.length" type="button" @click="opened = true">
    {{ t('media.showAllParts', { n: audios.length }) }}
  </SC_More>
</template>

<script setup lang="ts">
// Записи аудио-поста строками: номер, название, длительность. Длинный список в
// ленте свёрнут; играющая запись видна всегда.

import { useI18n } from 'vue-i18n'
import { useAudioRows, type AudioRowProps } from '@/features/media/use-audio-rows'
import { PauseIcon, PlayIcon } from '@/components/icons'

import { formatDuration } from '@/services/media/media-post'
import { SC_More, SC_Row, SC_RowIcon, SC_Rows } from './post-audios.styled'

const props = defineProps<AudioRowProps>()
const emit = defineEmits<{ select: [index: number] }>()

const { t } = useI18n()
const { shown, opened, titleOf, rowLabel } = useAudioRows(props)
</script>
