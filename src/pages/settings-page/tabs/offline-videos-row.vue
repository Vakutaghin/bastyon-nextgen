<template>
  <SC_CacheRow v-if="store.available" data-testid="offline-videos-settings">
    <SC_SystemLabel>
      <SC_SystemTitle
        >{{ t('offlineVideo.settingsTitle') }} <HelpLink topic="offline-video#where"
      /></SC_SystemTitle>
      <SC_SystemHint>{{ t('offlineVideo.settingsHint') }}</SC_SystemHint>
      <SC_CacheUsage>{{ usageText }}</SC_CacheUsage>
    </SC_SystemLabel>
    <SC_CacheControls>
      <SC_QualityRow :aria-label="t('offlineVideo.defaultQuality')">
        <SC_ScaleButton
          v-for="choice in OFFLINE_QUALITY_CHOICES"
          :key="String(choice)"
          :active="store.qualityPref === choice"
          type="button"
          @click="store.setQualityPref(choice)"
        >
          {{ choice === 'ask' ? t('offlineVideo.ask') : `${choice}p` }}
        </SC_ScaleButton>
      </SC_QualityRow>
      <SC_SwitchLine v-if="isAndroid">
        <Switch
          :checked="store.wifiOnly"
          data-testid="offline-wifi-only"
          @change="(v: boolean) => store.setWifiOnly(Boolean(v))"
        />
        <span>{{ t('offlineVideo.wifiOnly') }}</span>
      </SC_SwitchLine>
      <SC_DangerButton type="button" :disabled="!hasAny || clearing" @click="onClear">
        {{ clearing ? t('settings.system.clearing') : t('offlineVideo.removeAll') }}
      </SC_DangerButton>
    </SC_CacheControls>
  </SC_CacheRow>
  <OfflineLocationRow v-if="store.available" />
  <SC_CacheRow v-if="store.available" data-testid="offline-auto-settings">
    <SC_SystemLabel>
      <SC_SystemTitle>{{ t('offlineVideo.autoSubs') }}</SC_SystemTitle>
      <SC_SystemHint>{{ t('offlineVideo.autoSubsHint') }}</SC_SystemHint>
    </SC_SystemLabel>
    <SC_CacheControls>
      <Switch
        :checked="store.autoSubs"
        :aria-label="t('offlineVideo.autoSubs')"
        data-testid="offline-auto-subs"
        @change="(v: boolean) => store.setAutoSubs(Boolean(v))"
      />
    </SC_CacheControls>
  </SC_CacheRow>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Switch from '@/components/switch'
import OfflineLocationRow from './offline-location-row.vue'
import {
  SC_CacheControls,
  SC_CacheRow,
  SC_CacheUsage,
  SC_DangerButton,
  SC_QualityRow,
  SC_ScaleButton,
  SC_SwitchLine,
  SC_SystemHint,
  SC_SystemLabel,
  SC_SystemTitle,
} from './system-tab.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useOfflineVideosRow } from '@/features/settings/use-offline-videos-row'
const { t, store, isAndroid, clearing, hasAny, usageText, onClear, OFFLINE_QUALITY_CHOICES } =
  useOfflineVideosRow((options) => Modal.confirm(options))
</script>
