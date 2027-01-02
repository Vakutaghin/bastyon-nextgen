<template>
  <!-- Чем идут запросы к блокчейну: прокси или ноды напрямую (helpers/api/direct-nodes).
       Только в приложениях: в браузере к нодам напрямую не подключиться. -->
  <SC_ConnectionRow data-testid="connection-mode">
    <SC_SystemLabel>
      <SC_ConnectionHead>
        <SC_SystemTitle
          >{{ t('settings.network.title') }} <HelpLink topic="settings#network"
        /></SC_SystemTitle>
        <Tooltip
          :title="t('settings.network.info')"
          :trigger="['hover', 'focus', 'click']"
          placement="top"
        >
          <SC_InfoButton type="button" :aria-label="t('settings.network.infoLabel')">
            <InfoCircleOutlined />
          </SC_InfoButton>
        </Tooltip>
      </SC_ConnectionHead>
      <SC_SystemHint>{{ t('settings.network.hint') }}</SC_SystemHint>
      <SC_ConnectionStatus role="status" data-testid="connection-status">
        {{ status }}
      </SC_ConnectionStatus>
      <SC_SystemHint v-if="details">{{ details }}</SC_SystemHint>
      <SC_ConnectionHead>
        <SC_ScaleButton type="button" :active="false" :disabled="!canCheck" @click="check">{{
          t('settings.network.check')
        }}</SC_ScaleButton>
        <SC_ConnectionStatus role="status">{{ result }}</SC_ConnectionStatus>
      </SC_ConnectionHead>
    </SC_SystemLabel>
    <SC_ScaleRow role="radiogroup" :aria-label="t('settings.network.title')">
      <SC_ScaleButton
        v-for="mode in MODES"
        :key="mode"
        role="radio"
        :aria-checked="state.mode === mode"
        :active="state.mode === mode"
        :disabled="torOn"
        type="button"
        @click="setConnectionMode(mode)"
      >
        {{ t(`settings.network.mode.${mode}`) }}
      </SC_ScaleButton>
    </SC_ScaleRow>
  </SC_ConnectionRow>
</template>

<script setup lang="ts">
import Tooltip from '@/components/tooltip'
import { InfoCircleOutlined } from '@/components/icons'
import {
  SC_ScaleButton,
  SC_ScaleRow,
  SC_SystemHint,
  SC_SystemLabel,
  SC_SystemTitle,
} from './system-tab.styled'
import {
  SC_ConnectionHead,
  SC_ConnectionRow,
  SC_ConnectionStatus,
  SC_InfoButton,
} from './connection-mode-section.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useConnectionModeSection } from '@/features/settings/use-connection-mode-section'
const { t, state, torOn, status, details, result, canCheck, check, setConnectionMode, MODES } =
  useConnectionModeSection()
</script>
