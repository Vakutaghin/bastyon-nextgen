<script setup lang="ts">
import OrbitSwitch from '../controls/orbit-switch.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import ConnectionModeSection from './connection-mode-section.vue'
import OfflineVideosRow from './offline-videos-row.vue'
import HelpLink from '../help/topic-link.vue'
import { useSystemTab } from '@/features/settings/use-system-tab'
const {
  t,
  prefs,
  isDesktop,
  clearing,
  autostartBusy,
  windowPrefs,
  windowPrefsBusy,
  CLOSE_OPTIONS,
  saveWindowPrefs,
  storage,
  usage,
  cacheRows,
  onClearKind,
  onStoreDecrypted,
  onAnimations,
  onScale,
  onAutostart,
  onClearCache,
  formatFileSize,
  UI_SCALES,
  directAvailable,
  formatLimit,
} = useSystemTab(useQuestion())
</script>

<template>
  <h2>{{ t('settings.tabs.system') }} <HelpLink topic="settings#system" /></h2>

  <section class="card">
    <ConnectionModeSection v-if="directAvailable()" />

    <OrbitSwitch
      :description="t('settings.system.animationsHint')"
      :label="t('settings.system.animations')"
      :model-value="prefs.animations"
      @update:model-value="onAnimations"
    />

    <div class="row" v-if="isDesktop">
      <div class="info">
        <strong>{{ t('settings.system.uiScale') }}</strong>
        <p>{{ t('settings.system.uiScaleHint') }}</p>
      </div>
      <div class="options">
        <button
          class="choice"
          v-for="scale in UI_SCALES"
          :key="scale"
          :aria-pressed="prefs.uiScale === scale ? 'true' : 'false'"
          type="button"
          @click="onScale(scale)"
        >
          {{ scale }}%
        </button>
      </div>
    </div>

    <OrbitSwitch
      v-if="isDesktop"
      :description="t('settings.system.autostartHint')"
      :label="t('settings.system.autostart')"
      :model-value="prefs.autostart"
      :disabled="autostartBusy"
      @update:model-value="onAutostart"
    />

    <div
      class="row"
      v-if="windowPrefs && windowPrefs.platform !== 'macos'"
      data-testid="close-action"
    >
      <div class="info">
        <strong>{{ t('settings.system.closeAction') }}</strong>
        <p>
          {{
            windowPrefs.trayAvailable
              ? t('settings.system.closeActionHint')
              : t('settings.system.closeNoTray')
          }}
        </p>
      </div>
      <div class="options" v-if="windowPrefs.trayAvailable">
        <button
          class="choice"
          v-for="opt in CLOSE_OPTIONS"
          :key="String(opt.toTray)"
          :aria-pressed="windowPrefs.closeToTray === opt.toTray ? 'true' : 'false'"
          type="button"
          :disabled="windowPrefsBusy"
          @click="saveWindowPrefs({ closeToTray: opt.toTray })"
        >
          {{ t(opt.labelKey) }}
        </button>
      </div>
    </div>

    <OrbitSwitch
      v-if="windowPrefs?.platform === 'macos'"
      data-testid="menu-bar-icon"
      :description="t('settings.system.menuBarIconHint')"
      :model-value="windowPrefs.menuBarIcon"
      :disabled="windowPrefsBusy"
      :label="t('settings.system.menuBarIcon')"
      @update:model-value="saveWindowPrefs({ menuBarIcon: Boolean($event) })"
    />
  </section>

  <h2>{{ t('settings.system.storageTitle') }} <HelpLink topic="local-data" /></h2>
  <section class="card">
    <template v-if="usage">
      <div class="row" v-for="row in cacheRows" :key="row.kind" :data-testid="`cache-${row.kind}`">
        <div class="info">
          <strong>{{ row.title }}</strong>
          <p>{{ row.hint }}</p>
          <small>
            {{
              t('settings.system.cacheUsage', {
                used: formatFileSize(row.used),
                limit: formatLimit(row.limit),
              })
            }}
          </small>
        </div>
        <div class="options">
          <div class="options" :aria-label="t('settings.system.cacheLimit')">
            <button
              class="choice"
              v-for="limit in row.limits"
              :key="limit"
              :aria-pressed="row.limit === limit ? 'true' : 'false'"
              type="button"
              @click="storage.setLimit(row.kind, limit)"
            >
              {{ formatLimit(limit) }}
            </button>
          </div>
          <OrbitButton
            variant="danger"
            type="button"
            :disabled="storage.clearing !== null"
            @click="onClearKind(row.kind)"
          >
            {{
              storage.clearing === row.kind
                ? t('settings.system.clearing')
                : t('settings.system.clearButton')
            }}
          </OrbitButton>
        </div>
      </div>
    </template>

    <OfflineVideosRow />

    <OrbitSwitch
      :description="t('settings.system.storeDecryptedHint')"
      :model-value="prefs.storeDecryptedMessages"
      :label="t('settings.system.storeDecrypted')"
      data-testid="store-decrypted"
      @update:model-value="onStoreDecrypted"
    />

    <div class="row">
      <div class="info">
        <strong>{{ t('settings.system.clearCache') }}</strong>
        <p>{{ t('settings.system.clearCacheHint') }}</p>
      </div>
      <OrbitButton variant="danger" type="button" :disabled="clearing" @click="onClearCache">
        {{ clearing ? t('settings.system.clearing') : t('settings.system.clearButton') }}
      </OrbitButton>
    </div>
  </section>
</template>
