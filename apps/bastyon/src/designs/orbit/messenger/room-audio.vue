<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Play, Pause, X } from '@lucide/vue'
import { useVoicePlayer } from '@/features/messenger/room/use-voice-player'
import type { Message } from '@/features/messenger/types'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{ message: Message }>()
const { t } = useI18n()
const {
  isPlaying,
  isLoading,
  hasError,
  showsPosition,
  togglePlay,
  container,
  isBlocked,
  rateLabel,
  timeLabel,
  onSeekByClick,
  nextVoiceRate,
} = useVoicePlayer(props)
</script>
<template>
  <div class="voice-player" data-testid="audio-message">
    <OrbitButton
      :disabled="!message.url || isBlocked"
      :icon-label="t(isLoading ? 'chat.audioCancel' : isPlaying ? 'chat.pause' : 'chat.play')"
      @click="togglePlay"
    >
      <X v-if="isLoading" :size="16" /><Pause v-else-if="isPlaying" :size="16" /><Play
        v-else
        :size="16"
      />
    </OrbitButton>
    <div class="wave" :ref="(el) => (container = el as HTMLElement)" @click="onSeekByClick"></div>
    <small>{{ timeLabel }}</small>
    <button
      v-if="showsPosition"
      type="button"
      class="rate"
      :aria-label="t('chat.voiceSpeed', { rate: rateLabel })"
      @click="nextVoiceRate"
    >
      {{ rateLabel }}
    </button>
  </div>
  <small v-if="hasError || !message.url">{{ hasError || t('messenger.audioNoUrl') }}</small>
</template>
