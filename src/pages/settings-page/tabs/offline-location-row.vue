<template>
  <SC_CacheRow v-if="store.canChooseLocation && location" data-testid="offline-location-settings">
    <SC_SystemLabel>
      <SC_SystemTitle
        >{{ t('offlineVideo.locationTitle') }} <HelpLink topic="offline-video#where"
      /></SC_SystemTitle>
      <SC_SystemHint>{{
        isAndroid ? t('offlineVideo.locationHintAndroid') : t('offlineVideo.locationHint')
      }}</SC_SystemHint>
      <SC_LocationPath v-if="location.path" :title="location.path">{{
        location.path
      }}</SC_LocationPath>
      <SC_LocationWarn v-if="unavailableText" role="alert">{{ unavailableText }}</SC_LocationWarn>
      <SC_CacheUsage v-if="store.moving" role="status">{{ movingText }}</SC_CacheUsage>
    </SC_SystemLabel>
    <SC_CacheControls>
      <SC_ScaleRow v-if="isAndroid" :aria-label="t('offlineVideo.locationTitle')">
        <SC_ScaleButton
          :active="location.current !== 'sd'"
          :disabled="!!store.moving"
          type="button"
          data-testid="offline-location-internal"
          @click="move('internal')"
        >
          {{ t('offlineVideo.phoneMemory') }}
        </SC_ScaleButton>
        <SC_ScaleButton
          v-if="location.sd || location.current === 'sd'"
          :active="location.current === 'sd'"
          :disabled="!!store.moving"
          type="button"
          data-testid="offline-location-sd"
          @click="move('sd')"
        >
          {{ t('offlineVideo.sdCard') }}
        </SC_ScaleButton>
      </SC_ScaleRow>
      <template v-else>
        <SC_ActionButton
          type="button"
          :disabled="!!store.moving"
          data-testid="offline-location-choose"
          @click="chooseFolder"
        >
          {{ t('offlineVideo.chooseFolder') }}
        </SC_ActionButton>
        <SC_ActionButton
          v-if="!location.isDefault || location.unavailable"
          type="button"
          :disabled="!!store.moving"
          data-testid="offline-location-default"
          @click="move(null)"
        >
          {{ t('offlineVideo.defaultFolder') }}
        </SC_ActionButton>
      </template>
    </SC_CacheControls>
  </SC_CacheRow>
</template>

<script setup lang="ts">
import {
  SC_ActionButton,
  SC_CacheControls,
  SC_CacheRow,
  SC_CacheUsage,
  SC_LocationPath,
  SC_LocationWarn,
  SC_ScaleButton,
  SC_ScaleRow,
  SC_SystemHint,
  SC_SystemLabel,
  SC_SystemTitle,
} from './system-tab.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useOfflineLocationRow } from '@/features/settings/use-offline-location-row'
const { t, store, isAndroid, location, unavailableText, movingText, move, chooseFolder } =
  useOfflineLocationRow()
</script>
