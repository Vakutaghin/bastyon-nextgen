<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import ModuleInfo from './module-info.vue'
import HelpLink from '../help/topic-link.vue'
import { useIpfsSection } from '@/features/settings/use-ipfs-section'
const { t, ipfs, statusLabel, onInstall, onUninstall } = useIpfsSection(useQuestion())
</script>

<template>
  <section class="card" v-if="ipfs.available" data-testid="ipfs-module">
    <div class="bar">
      <h3>{{ t('settings.ipfs.title') }} <HelpLink topic="ipfs-module" /></h3>
      <small>{{ statusLabel }}</small>
    </div>
    <p>{{ t('settings.ipfs.description') }}</p>
    <ModuleInfo module="ipfs" />
    <div class="options">
      <OrbitButton v-if="ipfs.installed" variant="danger" :busy="ipfs.busy" @click="onUninstall">
        {{ t('settings.ipfs.uninstall') }}
      </OrbitButton>
      <OrbitButton
        v-else
        :busy="ipfs.status === 'installing'"
        data-testid="ipfs-install"
        @click="onInstall"
      >
        {{ t('settings.ipfs.install') }}
      </OrbitButton>
    </div>
  </section>
</template>
