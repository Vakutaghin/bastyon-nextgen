<script setup lang="ts">
import OrbitSwitch from '../controls/orbit-switch.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import OfflineLocationRow from './offline-location-row.vue'
import HelpLink from '../help/topic-link.vue'
import { useOfflineVideosRow } from '@/features/settings/use-offline-videos-row'
const { t, store, isAndroid, clearing, hasAny, usageText, onClear, OFFLINE_QUALITY_CHOICES } =
  useOfflineVideosRow(useQuestion())
</script>

<template>
  <div class="row" v-if="store.available" data-testid="offline-videos-settings">
    <div class="info">
      <strong
        >{{ t('offlineVideo.settingsTitle') }} <HelpLink topic="offline-video#where"
      /></strong>
      <p>{{ t('offlineVideo.settingsHint') }}</p>
      <small>{{ usageText }}</small>
    </div>
    <div class="options">
      <div class="options" :aria-label="t('offlineVideo.defaultQuality')">
        <button
          class="choice"
          v-for="choice in OFFLINE_QUALITY_CHOICES"
          :key="String(choice)"
          :aria-pressed="store.qualityPref === choice"
          type="button"
          @click="store.setQualityPref(choice)"
        >
          {{ choice === 'ask' ? t('offlineVideo.ask') : `${choice}p` }}
        </button>
      </div>
      <div v-if="isAndroid">
        <OrbitSwitch
          :label="t('offlineVideo.wifiOnly')"
          :model-value="store.wifiOnly"
          data-testid="offline-wifi-only"
          @update:model-value="(v: boolean) => store.setWifiOnly(Boolean(v))"
        />
      </div>
      <OrbitButton variant="danger" type="button" :disabled="!hasAny || clearing" @click="onClear">
        {{ clearing ? t('settings.system.clearing') : t('offlineVideo.removeAll') }}
      </OrbitButton>
    </div>
  </div>
  <OfflineLocationRow v-if="store.available" />
  <div class="row" v-if="store.available" data-testid="offline-auto-settings">
    <div class="options">
      <OrbitSwitch
        :description="t('offlineVideo.autoSubsHint')"
        :model-value="store.autoSubs"
        :label="t('offlineVideo.autoSubs')"
        data-testid="offline-auto-subs"
        @update:model-value="(v: boolean) => store.setAutoSubs(Boolean(v))"
      />
    </div>
  </div>
</template>
