<template>
  <!-- Tor (десктоп): скачивается сам при первом включении кнопкой в шапке,
       здесь — состояние и удаление. На Android он встроен — карточки нет. -->
  <SC_ModuleCard
    v-if="tor.available && !tor.builtin && tor.installed !== null"
    data-testid="tor-module"
  >
    <SC_ModuleHead>
      <SC_ModuleTitle
        >{{ t('settings.modules.tor.title') }} <HelpLink topic="tor"
      /></SC_ModuleTitle>
      <SC_ModuleStatus>{{ statusLabel }}</SC_ModuleStatus>
    </SC_ModuleHead>
    <SC_ModuleDesc>{{ t('settings.modules.tor.description') }}</SC_ModuleDesc>
    <ModuleInfo module="tor" />

    <SC_ModuleActions v-if="!tor.installed">
      {{ t('settings.modules.tor.downloadsOnEnable') }}
      <Button :disabled="importing || tor.status === 'installing'" @click="onImport">
        {{ t('settings.modules.tor.importBundle') }}
      </Button>
    </SC_ModuleActions>
    <SC_ModuleActions v-else>
      <Button size="small" danger :disabled="tor.enabled" @click="onRemove">
        {{ t('settings.modules.tor.remove') }}
      </Button>
      <span v-if="tor.enabled">{{ t('settings.modules.tor.turnOffFirst') }}</span>
    </SC_ModuleActions>
    <SC_ModuleError v-if="error" role="alert">{{ error }}</SC_ModuleError>
  </SC_ModuleCard>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Button from '@/components/button'
import ModuleInfo from './module-info.vue'
import {
  SC_ModuleActions,
  SC_ModuleCard,
  SC_ModuleDesc,
  SC_ModuleError,
  SC_ModuleHead,
  SC_ModuleStatus,
  SC_ModuleTitle,
} from './compression-module-section.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useTorModuleSection } from '@/features/settings/use-tor-module-section'
const { t, tor, error, statusLabel, onRemove, importing, onImport } = useTorModuleSection(
  (options) => Modal.confirm(options)
)
</script>
