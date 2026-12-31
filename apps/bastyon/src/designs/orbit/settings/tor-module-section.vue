<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import ModuleInfo from './module-info.vue'
import HelpLink from '../help/topic-link.vue'
import { useTorModuleSection } from '@/features/settings/use-tor-module-section'
const { t, tor, error, statusLabel, onRemove, importing, onImport } =
  useTorModuleSection(useQuestion())
</script>

<template>
  <section
    class="card"
    v-if="tor.available && !tor.builtin && tor.installed !== null"
    data-testid="tor-module"
  >
    <div class="bar">
      <h3>{{ t('settings.modules.tor.title') }} <HelpLink topic="tor" /></h3>
      <small>{{ statusLabel }}</small>
    </div>
    <p>{{ t('settings.modules.tor.description') }}</p>
    <ModuleInfo module="tor" />

    <div class="options" v-if="!tor.installed">
      {{ t('settings.modules.tor.downloadsOnEnable') }}
      <OrbitButton :disabled="importing || tor.status === 'installing'" @click="onImport">
        {{ t('settings.modules.tor.importBundle') }}
      </OrbitButton>
    </div>
    <div class="options" v-else>
      <OrbitButton variant="danger" :disabled="tor.enabled" @click="onRemove">
        {{ t('settings.modules.tor.remove') }}
      </OrbitButton>
      <span v-if="tor.enabled">{{ t('settings.modules.tor.turnOffFirst') }}</span>
    </div>
    <p class="warning" v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
