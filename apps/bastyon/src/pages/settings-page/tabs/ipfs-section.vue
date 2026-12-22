<template>
  <!-- Модуль Kubo (десктоп): скачать и включить — то же, что кнопка в шапке,
       удалить — с диска целиком. -->
  <SC_IpfsCard v-if="ipfs.available" data-testid="ipfs-module">
    <SC_IpfsHead>
      <SC_IpfsTitle>{{ t('settings.ipfs.title') }} <HelpLink topic="ipfs-module" /></SC_IpfsTitle>
      <SC_IpfsStatus>{{ statusLabel }}</SC_IpfsStatus>
    </SC_IpfsHead>
    <SC_IpfsDesc>{{ t('settings.ipfs.description') }}</SC_IpfsDesc>
    <ModuleInfo module="ipfs" />
    <SC_IpfsActions>
      <Button v-if="ipfs.installed" danger :loading="ipfs.busy" @click="onUninstall">
        {{ t('settings.ipfs.uninstall') }}
      </Button>
      <Button
        v-else
        :loading="ipfs.status === 'installing'"
        data-testid="ipfs-install"
        @click="onInstall"
      >
        {{ t('settings.ipfs.install') }}
      </Button>
    </SC_IpfsActions>
  </SC_IpfsCard>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Button from '@/components/button'
import ModuleInfo from './module-info.vue'
import {
  SC_IpfsCard,
  SC_IpfsHead,
  SC_IpfsTitle,
  SC_IpfsStatus,
  SC_IpfsDesc,
  SC_IpfsActions,
} from './ipfs-section.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useIpfsSection } from '@/features/settings/use-ipfs-section'
const { t, ipfs, statusLabel, onInstall, onUninstall } = useIpfsSection((options) =>
  Modal.confirm(options)
)
</script>
