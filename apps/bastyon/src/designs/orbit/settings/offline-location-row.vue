<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'

import HelpLink from '../help/topic-link.vue'
import { useOfflineLocationRow } from '@/features/settings/use-offline-location-row'
const { t, store, isAndroid, location, unavailableText, movingText, move, chooseFolder } =
  useOfflineLocationRow()
</script>

<template>
  <div
    class="row"
    v-if="store.canChooseLocation && location"
    data-testid="offline-location-settings"
  >
    <div class="info">
      <strong
        >{{ t('offlineVideo.locationTitle') }} <HelpLink topic="offline-video#where"
      /></strong>
      <p>
        {{ isAndroid ? t('offlineVideo.locationHintAndroid') : t('offlineVideo.locationHint') }}
      </p>
      <small v-if="location.path" :title="location.path">{{ location.path }}</small>
      <p class="warning" v-if="unavailableText" role="alert">{{ unavailableText }}</p>
      <small v-if="store.moving" role="status">{{ movingText }}</small>
    </div>
    <div class="options">
      <div class="options" v-if="isAndroid" :aria-label="t('offlineVideo.locationTitle')">
        <button
          class="choice"
          :aria-pressed="location.current !== 'sd'"
          :disabled="!!store.moving"
          type="button"
          data-testid="offline-location-internal"
          @click="move('internal')"
        >
          {{ t('offlineVideo.phoneMemory') }}
        </button>
        <button
          class="choice"
          v-if="location.sd || location.current === 'sd'"
          :aria-pressed="location.current === 'sd'"
          :disabled="!!store.moving"
          type="button"
          data-testid="offline-location-sd"
          @click="move('sd')"
        >
          {{ t('offlineVideo.sdCard') }}
        </button>
      </div>
      <template v-else>
        <OrbitButton
          type="button"
          :disabled="!!store.moving"
          data-testid="offline-location-choose"
          @click="chooseFolder"
        >
          {{ t('offlineVideo.chooseFolder') }}
        </OrbitButton>
        <OrbitButton
          v-if="!location.isDefault || location.unavailable"
          type="button"
          :disabled="!!store.moving"
          data-testid="offline-location-default"
          @click="move(null)"
        >
          {{ t('offlineVideo.defaultFolder') }}
        </OrbitButton>
      </template>
    </div>
  </div>
</template>
