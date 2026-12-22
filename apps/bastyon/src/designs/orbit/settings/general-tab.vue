<script setup lang="ts">
import OrbitSwitch from '../controls/orbit-switch.vue'

import HelpLink from '../help/topic-link.vue'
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

<template>
  <h2>{{ t('settings.tabs.general') }} <HelpLink topic="settings#general" /></h2>
  <section class="card">
    <div class="row">
      <div class="info">
        <strong>{{ languageLabel }}</strong>
      </div>
      <div class="options">
        <button
          class="choice"
          v-for="lang in supportedLanguages"
          :key="lang"
          :aria-pressed="appLanguage === lang ? 'true' : 'false'"
          type="button"
          :title="LOCALE_NAMES[lang]"
          @click="onSetLanguage(lang)"
        >
          {{ lang.toUpperCase() }}
        </button>
      </div>
    </div>
    <div class="row">
      <div class="info">
        <strong>{{ t('settings.general.theme') }}</strong>
      </div>
      <div class="options">
        <button
          class="choice"
          v-for="opt in themeOptions"
          :key="opt.value"
          :aria-pressed="themeMode === opt.value ? 'true' : 'false'"
          type="button"
          @click="setTheme(opt.value)"
        >
          {{ t(opt.labelKey) }}
        </button>
      </div>
    </div>

    <OrbitSwitch
      data-testid="high-contrast-setting"
      :description="t('settings.general.highContrastHint')"
      :label="t('settings.general.highContrast')"
      :model-value="prefs.highContrast"
      @update:model-value="setFlag('highContrast', $event)"
    />

    <div class="row" v-if="!mobile" data-testid="page-width-setting">
      <div class="info">
        <strong>{{ t('settings.general.pageWidth') }}</strong>
        <p>{{ t('settings.general.pageWidthHint') }}</p>
      </div>
      <div class="options">
        <button
          class="choice"
          v-for="opt in pageWidthOptions"
          :key="opt.value"
          :aria-pressed="pageWidth === opt.value ? 'true' : 'false'"
          type="button"
          @click="setPageWidth(opt.value)"
        >
          {{ t(opt.labelKey) }}
        </button>
      </div>
    </div>
    <OrbitSwitch
      v-if="!mobile"
      :description="t('settings.general.pageWidthButtonHint')"
      :model-value="widthButtonShown"
      :label="t('settings.general.pageWidthButton')"
      @update:model-value="onWidthButton"
    />
  </section>

  <h2>{{ t('settings.content.title') }}</h2>
  <section class="card">
    <OrbitSwitch
      :description="t('settings.content.embeddedVideoHint')"
      :label="t('settings.content.embeddedVideo')"
      :model-value="prefs.embeddedVideo"
      @update:model-value="setFlag('embeddedVideo', $event)"
    />

    <OrbitSwitch
      :description="t('settings.content.videoAutoplayHint')"
      :label="t('settings.content.videoAutoplay')"
      :model-value="prefs.videoAutoplay"
      @update:model-value="setFlag('videoAutoplay', $event)"
    />

    <OrbitSwitch
      :description="t('settings.content.mobileVideoUploadHint')"
      :label="t('settings.content.mobileVideoUpload')"
      data-testid="mobile-video-upload"
      :model-value="prefs.allowMobileVideoUpload"
      @update:model-value="setFlag('allowMobileVideoUpload', $event)"
    />

    <OrbitSwitch
      :description="t('settings.content.linkPreviewsHint')"
      :label="t('settings.content.linkPreviews')"
      :model-value="prefs.linkPreviews"
      @update:model-value="setFlag('linkPreviews', $event)"
    />

    <div class="row">
      <div class="info">
        <strong>{{ t('settings.content.commentsOrder') }}</strong>
        <p>{{ t('settings.content.commentsOrderHint') }}</p>
      </div>
      <div class="options">
        <button
          class="choice"
          v-for="opt in COMMENTS_ORDER_OPTIONS"
          :key="opt.value"
          :aria-pressed="prefs.commentsOrder === opt.value ? 'true' : 'false'"
          type="button"
          @click="setOrder(opt.value)"
        >
          {{ t(opt.labelKey) }}
        </button>
      </div>
    </div>

    <OrbitSwitch
      v-if="!mobile"
      :description="t('settings.content.chatButtonHint')"
      :model-value="prefs.chatButton"
      :label="t('settings.content.chatButton')"
      @update:model-value="setFlag('chatButton', $event)"
    />
  </section>

  <template v-if="usageStatsShown">
    <h2>{{ t('settings.usageStats.title') }}</h2>
    <section class="card">
      <OrbitSwitch
        data-testid="usage-stats-setting"
        :description="t('settings.usageStats.hint')"
        :model-value="prefs.usageStats"
        :label="t('settings.usageStats.toggle')"
        @update:model-value="setFlag('usageStats', $event)"
      />
    </section>
  </template>
</template>
