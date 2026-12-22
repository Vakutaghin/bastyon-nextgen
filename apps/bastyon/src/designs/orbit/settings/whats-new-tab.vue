<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'

import { useChangelog } from '@/composables/use-changelog'
const { entries } = useChangelog()
import HelpLink from '../help/topic-link.vue'
import { useWhatsNewTab } from '@/features/settings/use-whats-new-tab'
const { t, appVersion, platformLabel, checking, check, updateStatus } = useWhatsNewTab()
</script>

<template>
  <h2>{{ t('settings.tabs.whatsNew') }} <HelpLink topic="updates" /></h2>
  <section class="card">
    <strong>
      {{ t('settings.about.version', { version: appVersion }) }}
      <small>{{ platformLabel }} · {{ updateStatus }}</small>
    </strong>
    <OrbitButton type="button" :disabled="checking" @click="void check()">
      {{ t('update.checkNow') }}
    </OrbitButton>
  </section>
  <p v-if="!entries.length">{{ t('changelog.empty') }}</p>
  <article v-for="entry in entries" :key="entry.version" class="card release">
    <h3>{{ entry.displayVersion }}</h3>
    <div v-html="entry.html" />
  </article>
</template>
