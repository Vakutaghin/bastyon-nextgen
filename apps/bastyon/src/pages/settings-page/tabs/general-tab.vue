<template>
  <SC_SettingsSectionTitle
    >{{ t('settings.tabs.general') }} <HelpLink topic="settings#general"
  /></SC_SettingsSectionTitle>
  <SC_SystemSection>
    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ languageLabel }}</SC_SystemTitle>
      </SC_SystemLabel>
      <SC_ScaleRow>
        <SC_ScaleButton
          v-for="lang in supportedLanguages"
          :key="lang"
          :active="appLanguage === lang"
          :aria-pressed="appLanguage === lang ? 'true' : 'false'"
          type="button"
          :title="LOCALE_NAMES[lang]"
          @click="onSetLanguage(lang)"
        >
          {{ lang.toUpperCase() }}
        </SC_ScaleButton>
      </SC_ScaleRow>
    </SC_SystemRow>
    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.general.theme') }}</SC_SystemTitle>
      </SC_SystemLabel>
      <SC_ScaleRow>
        <SC_ScaleButton
          v-for="opt in themeOptions"
          :key="opt.value"
          :active="themeMode === opt.value"
          :aria-pressed="themeMode === opt.value ? 'true' : 'false'"
          type="button"
          @click="setTheme(opt.value)"
        >
          {{ t(opt.labelKey) }}
        </SC_ScaleButton>
      </SC_ScaleRow>
    </SC_SystemRow>
    <!-- Повышенная контрастность: серый текст и рамки темнее, рамка фокуса заметнее. -->
    <SC_SystemRow data-testid="high-contrast-setting">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.general.highContrast') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.general.highContrastHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :aria-label="t('settings.general.highContrast')"
        :checked="prefs.highContrast"
        @change="setFlag('highContrast', $event)"
      />
    </SC_SystemRow>
    <!-- Ширина — только на компьютере: на телефоне и планшете страница и так во всю ширину. -->
    <SC_SystemRow v-if="!mobile" data-testid="page-width-setting">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.general.pageWidth') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.general.pageWidthHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <SC_ScaleRow>
        <SC_ScaleButton
          v-for="opt in pageWidthOptions"
          :key="opt.value"
          :active="pageWidth === opt.value"
          :aria-pressed="pageWidth === opt.value ? 'true' : 'false'"
          type="button"
          @click="setPageWidth(opt.value)"
        >
          {{ t(opt.labelKey) }}
        </SC_ScaleButton>
      </SC_ScaleRow>
    </SC_SystemRow>
    <SC_SystemRow v-if="!mobile">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.general.pageWidthButton') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.general.pageWidthButtonHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :checked="widthButtonShown"
        :aria-label="t('settings.general.pageWidthButton')"
        @change="onWidthButton"
      />
    </SC_SystemRow>
  </SC_SystemSection>

  <SC_SettingsSectionTitle>{{ t('settings.content.title') }}</SC_SettingsSectionTitle>
  <SC_SystemSection>
    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.content.embeddedVideo') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.content.embeddedVideoHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :aria-label="t('settings.content.embeddedVideo')"
        :checked="prefs.embeddedVideo"
        @change="setFlag('embeddedVideo', $event)"
      />
    </SC_SystemRow>

    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.content.videoAutoplay') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.content.videoAutoplayHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :aria-label="t('settings.content.videoAutoplay')"
        :checked="prefs.videoAutoplay"
        @change="setFlag('videoAutoplay', $event)"
      />
    </SC_SystemRow>

    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.content.mobileVideoUpload') }}</SC_SystemTitle>
        <SC_SystemHint id="mobile-video-upload-hint">{{
          t('settings.content.mobileVideoUploadHint')
        }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :aria-label="t('settings.content.mobileVideoUpload')"
        aria-describedby="mobile-video-upload-hint"
        :checked="prefs.allowMobileVideoUpload"
        @change="setFlag('allowMobileVideoUpload', $event)"
      />
    </SC_SystemRow>

    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.content.linkPreviews') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.content.linkPreviewsHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :aria-label="t('settings.content.linkPreviews')"
        :checked="prefs.linkPreviews"
        @change="setFlag('linkPreviews', $event)"
      />
    </SC_SystemRow>

    <SC_SystemRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.content.commentsOrder') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.content.commentsOrderHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <SC_ScaleRow>
        <SC_ScaleButton
          v-for="opt in COMMENTS_ORDER_OPTIONS"
          :key="opt.value"
          :active="prefs.commentsOrder === opt.value"
          :aria-pressed="prefs.commentsOrder === opt.value ? 'true' : 'false'"
          type="button"
          @click="setOrder(opt.value)"
        >
          {{ t(opt.labelKey) }}
        </SC_ScaleButton>
      </SC_ScaleRow>
    </SC_SystemRow>

    <!-- Круглая кнопка чата есть только на компьютере: на телефоне чаты — в нижней панели. -->
    <SC_SystemRow v-if="!mobile">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.content.chatButton') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.content.chatButtonHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <Switch
        :checked="prefs.chatButton"
        :aria-label="t('settings.content.chatButton')"
        @change="setFlag('chatButton', $event)"
      />
    </SC_SystemRow>
  </SC_SystemSection>

  <!-- Анонимная статистика — только в сборке с адресом сервера (usage-stats-config). -->
  <template v-if="usageStatsShown">
    <SC_SettingsSectionTitle>{{ t('settings.usageStats.title') }}</SC_SettingsSectionTitle>
    <SC_SystemSection>
      <SC_SystemRow data-testid="usage-stats-setting">
        <SC_SystemLabel>
          <SC_SystemTitle>{{ t('settings.usageStats.toggle') }}</SC_SystemTitle>
          <SC_SystemHint>{{ t('settings.usageStats.hint') }}</SC_SystemHint>
        </SC_SystemLabel>
        <Switch
          :checked="prefs.usageStats"
          :aria-label="t('settings.usageStats.toggle')"
          @change="setFlag('usageStats', $event)"
        />
      </SC_SystemRow>
    </SC_SystemSection>
  </template>
  <!-- Скачиваемые модули (IPFS, Tor, голосовой ввод, сжатие видео, mesh) — на
       вкладке «Модули». -->
</template>

<script setup lang="ts">
import Switch from '@/components/switch'
import {
  SC_ScaleButton,
  SC_ScaleRow,
  SC_SystemHint,
  SC_SystemLabel,
  SC_SystemRow,
  SC_SystemSection,
  SC_SystemTitle,
} from './system-tab.styled'
import { SC_SettingsSectionTitle } from '../settings-page.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useGeneralTab } from '@/features/settings/use-general-tab'
const {
  appLanguage,
  supportedLanguages,
  t,
  languageLabel,
  onSetLanguage,
  themeMode,
  setTheme,
  themeOptions,
  pageWidth,
  setPageWidth,
  mobile,
  pageWidthOptions,
  widthButtonShown,
  prefs,
  usageStatsShown,
  COMMENTS_ORDER_OPTIONS,
  setFlag,
  onWidthButton,
  setOrder,
  LOCALE_NAMES,
} = useGeneralTab()
</script>
