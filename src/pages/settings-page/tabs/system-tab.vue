<template>
  <SC_SettingsSectionTitle
    >{{ t('settings.tabs.system') }} <HelpLink topic="settings#system"
  /></SC_SettingsSectionTitle>

  <SC_SystemSection>
    <ConnectionModeSection v-if="directAvailable()" />

    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.system.animations') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.system.animationsHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :aria-label="t('settings.system.animations')"
        :checked="prefs.animations"
        @change="onAnimations"
      />
    </SC_SystemRow>

    <!-- Масштабом в браузере заведует сам браузер — настройку показываем только в десктопе. -->
    <SC_SystemRow v-if="isDesktop">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.system.uiScale') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.system.uiScaleHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <SC_ScaleRow>
        <SC_ScaleButton
          v-for="scale in UI_SCALES"
          :key="scale"
          :active="prefs.uiScale === scale"
          :aria-pressed="prefs.uiScale === scale ? 'true' : 'false'"
          type="button"
          @click="onScale(scale)"
        >
          {{ scale }}%
        </SC_ScaleButton>
      </SC_ScaleRow>
    </SC_SystemRow>

    <SC_SystemRow v-if="isDesktop">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.system.autostart') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.system.autostartHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :aria-label="t('settings.system.autostart')"
        :checked="prefs.autostart"
        :loading="autostartBusy"
        @change="onAutostart"
      />
    </SC_SystemRow>

    <!-- Крестик окна на Windows и Linux: в трей или выход. -->
    <SC_SystemRow v-if="windowPrefs && windowPrefs.platform !== 'macos'" data-testid="close-action">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.system.closeAction') }}</SC_SystemTitle>
        <SC_SystemHint>
          {{
            windowPrefs.trayAvailable
              ? t('settings.system.closeActionHint')
              : t('settings.system.closeNoTray')
          }}
        </SC_SystemHint>
      </SC_SystemLabel>
      <SC_ScaleRow v-if="windowPrefs.trayAvailable">
        <SC_ScaleButton
          v-for="opt in CLOSE_OPTIONS"
          :key="String(opt.toTray)"
          :active="windowPrefs.closeToTray === opt.toTray"
          :aria-pressed="windowPrefs.closeToTray === opt.toTray ? 'true' : 'false'"
          type="button"
          :disabled="windowPrefsBusy"
          @click="saveWindowPrefs({ closeToTray: opt.toTray })"
        >
          {{ t(opt.labelKey) }}
        </SC_ScaleButton>
      </SC_ScaleRow>
    </SC_SystemRow>

    <!-- macOS: крестик и так только прячет окно; значок в строке меню — по желанию. -->
    <SC_SystemRow v-if="windowPrefs?.platform === 'macos'" data-testid="menu-bar-icon">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.system.menuBarIcon') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.system.menuBarIconHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :checked="windowPrefs.menuBarIcon"
        :loading="windowPrefsBusy"
        :aria-label="t('settings.system.menuBarIcon')"
        @change="saveWindowPrefs({ menuBarIcon: Boolean($event) })"
      />
    </SC_SystemRow>
  </SC_SystemSection>

  <SC_SettingsSectionTitle
    >{{ t('settings.system.storageTitle') }} <HelpLink topic="local-data"
  /></SC_SettingsSectionTitle>
  <SC_SystemSection>
    <!-- Кэши приложения для компьютера. Предел держит само приложение (src-tauri
         storage): кэш больше него очищается при запуске и раз в полчаса. -->
    <template v-if="usage">
      <SC_CacheRow v-for="row in cacheRows" :key="row.kind" :data-testid="`cache-${row.kind}`">
        <SC_SystemLabel>
          <SC_SystemTitle>{{ row.title }}</SC_SystemTitle>
          <SC_SystemHint>{{ row.hint }}</SC_SystemHint>
          <SC_CacheUsage>
            {{
              t('settings.system.cacheUsage', {
                used: formatFileSize(row.used),
                limit: formatLimit(row.limit),
              })
            }}
          </SC_CacheUsage>
        </SC_SystemLabel>
        <SC_CacheControls>
          <SC_ScaleRow :aria-label="t('settings.system.cacheLimit')">
            <SC_ScaleButton
              v-for="limit in row.limits"
              :key="limit"
              :active="row.limit === limit"
              :aria-pressed="row.limit === limit ? 'true' : 'false'"
              type="button"
              @click="storage.setLimit(row.kind, limit)"
            >
              {{ formatLimit(limit) }}
            </SC_ScaleButton>
          </SC_ScaleRow>
          <SC_DangerButton
            type="button"
            :disabled="storage.clearing !== null"
            @click="onClearKind(row.kind)"
          >
            {{
              storage.clearing === row.kind
                ? t('settings.system.clearing')
                : t('settings.system.clearButton')
            }}
          </SC_DangerButton>
        </SC_CacheControls>
      </SC_CacheRow>
    </template>

    <!-- Скачанные ролики: место, качество по умолчанию, «Только по Wi-Fi». -->
    <OfflineVideosRow />

    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.system.storeDecrypted') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.system.storeDecryptedHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :checked="prefs.storeDecryptedMessages"
        :aria-label="t('settings.system.storeDecrypted')"
        data-testid="store-decrypted"
        @change="onStoreDecrypted"
      />
    </SC_SystemRow>

    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.system.clearCache') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.system.clearCacheHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <SC_DangerButton type="button" :disabled="clearing" @click="onClearCache">
        {{ clearing ? t('settings.system.clearing') : t('settings.system.clearButton') }}
      </SC_DangerButton>
    </SC_SystemRow>
  </SC_SystemSection>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Switch from '@/components/switch'
import { SC_SettingsSectionTitle } from '../settings-page-main.styled'
import ConnectionModeSection from './connection-mode-section.vue'
import OfflineVideosRow from './offline-videos-row.vue'
import {
  SC_CacheControls,
  SC_CacheRow,
  SC_CacheUsage,
  SC_DangerButton,
  SC_ScaleButton,
  SC_ScaleRow,
  SC_SystemHint,
  SC_SystemLabel,
  SC_SystemRow,
  SC_SystemSection,
  SC_SystemTitle,
} from './system-tab.styled'
import HelpLink from '@/b-components/help/help-link.vue'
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
} = useSystemTab((options) => Modal.confirm(options))
</script>
