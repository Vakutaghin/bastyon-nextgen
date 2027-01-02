<script setup lang="ts">
import HelpLink from '../help/topic-link.vue'
import { useConnectionModeSection } from '@/features/settings/use-connection-mode-section'
const { t, state, torOn, status, details, result, canCheck, check, setConnectionMode, MODES } =
  useConnectionModeSection()
</script>

<template>
  <div class="row" data-testid="connection-mode">
    <div class="info">
      <div class="options">
        <strong>{{ t('settings.network.title') }} <HelpLink topic="settings#network" /></strong>
        <details>
          <summary>{{ t('settings.network.infoLabel') }}</summary>
          <p>{{ t('settings.network.info') }}</p>
        </details>
      </div>
      <p>{{ t('settings.network.hint') }}</p>
      <small role="status" data-testid="connection-status">
        {{ status }}
      </small>
      <p v-if="details">{{ details }}</p>
      <div class="options">
        <button class="choice" type="button" :disabled="!canCheck" @click="check">
          {{ t('settings.network.check') }}
        </button>
        <small role="status">{{ result }}</small>
      </div>
    </div>
    <div class="options" role="radiogroup" :aria-label="t('settings.network.title')">
      <button
        class="choice"
        v-for="mode in MODES"
        :key="mode"
        role="radio"
        :aria-checked="state.mode === mode"
        :disabled="torOn"
        type="button"
        @click="setConnectionMode(mode)"
      >
        {{ t(`settings.network.mode.${mode}`) }}
      </button>
    </div>
  </div>
</template>
