<template>
  <SC_AudioMessage data-testid="audio-message">
    <SC_PlayButton v-if="isBlocked" :disabled="true" :aria-label="t('chat.audioLoading')">
      <SC_Spinner />
    </SC_PlayButton>
    <!-- Звук грузится по нажатию; ещё раз — отмена. -->
    <SC_PlayButton
      v-else-if="isLoading"
      data-testid="audio-loading"
      :aria-label="t('chat.audioCancel')"
      @click="togglePlay"
    >
      <SC_Spinner />
    </SC_PlayButton>
    <SC_PlayButton
      v-else
      :class="{ playing: isPlaying }"
      :disabled="!message.url"
      :aria-label="isPlaying ? t('chat.pause') : t('chat.play')"
      @click="togglePlay"
    >
      <PlayIcon v-if="!isPlaying" />
      <PauseIcon v-else />
    </SC_PlayButton>

    <SC_WaveContainer
      :ref="(el) => (container = el as HTMLElement)"
      :compact="compact"
      @click="onSeekByClick"
    >
      <SC_WaveSpinnerOverlay v-if="isBlocked">
        <SC_SpinnerRow>
          <SC_Spinner />
          <SC_UploadProgress v-if="message?.info?.uploadProgress">
            {{ message.info.uploadProgress }}%
          </SC_UploadProgress>
        </SC_SpinnerRow>
      </SC_WaveSpinnerOverlay>
    </SC_WaveContainer>
    <ListeningTools
      v-if="duration >= MIN_DURATION"
      :message-time="timeLabel"
      :duration="duration"
      :position="currentTime"
      @seek="seekTime"
    />
    <SC_TimeLabel v-else data-testid="audio-time">{{ timeLabel }}</SC_TimeLabel>
    <!-- Скорость — с первого «Слушать», как в Telegram: 1× → 1,25× → … → 2× → 1×.
         Общая для всех голосовых. -->
    <SC_RateButton
      v-if="showsPosition"
      type="button"
      data-testid="voice-rate"
      :aria-label="t('chat.voiceSpeed', { rate: rateLabel })"
      :title="t('chat.voiceSpeed', { rate: rateLabel })"
      @click.stop="nextVoiceRate"
    >
      {{ rateLabel }}
    </SC_RateButton>
    <SC_Error v-if="hasError">{{ hasError }}</SC_Error>
  </SC_AudioMessage>
</template>

<script setup lang="ts">
import ListeningTools from '@/ui/listening/listening-tools.vue'
import { MIN_DURATION } from '@/services/media/audio-positions'
import { useI18n } from 'vue-i18n'
import type { Message } from '@/features/messenger/types'
import { useVoicePlayer } from '@/features/messenger/room/use-voice-player'
import { PauseIcon, PlayIcon } from '@/components/icons'
import {
  SC_AudioMessage,
  SC_PlayButton,
  SC_WaveContainer,
  SC_TimeLabel,
  SC_Error,
  SC_WaveSpinnerOverlay,
  SC_Spinner,
  SC_SpinnerRow,
  SC_UploadProgress,
  SC_RateButton,
} from './styled'

const props = withDefaults(
  defineProps<{
    message: Message
    compact?: boolean
  }>(),
  { compact: false }
)

const { t } = useI18n()
const {
  currentTime,
  duration,
  seekTime,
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
