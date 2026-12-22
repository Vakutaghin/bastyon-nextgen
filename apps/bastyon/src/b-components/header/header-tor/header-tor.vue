<template>
  <Dropdown v-model:open="visible" :trigger="['click']" placement="bottomRight">
    <SC_TorWrapper
      v-key-activate="{ popup: true }"
      :variant="variant"
      role="button"
      tabindex="0"
      :aria-label="`Tor: ${statusLine}`"
      aria-haspopup="true"
      :aria-expanded="visible ? 'true' : 'false'"
      @click="onTriggerClick"
    >
      <CheckCircleFilled v-if="variant === 'ready'" :style="ICON_SIZE_XL" />
      <LoadingOutlined v-else-if="variant === 'busy'" :style="ICON_SIZE_XL" spin />
      <WarningFilled v-else-if="variant === 'failed'" :style="ICON_SIZE_XL" />
      <SafetyOutlined v-else :style="ICON_SIZE_XL" />
    </SC_TorWrapper>

    <template #overlay>
      <SC_TorMenu @click.stop @mousedown.stop>
        <!-- Подключение без Tor — тот же выбор, что в «Настройки → Система».
             С Tor он не действует, поэтому это отдельный блок над Tor. -->
        <template v-if="direct">
          <SC_NetBlock data-testid="header-connection-mode">
            <SC_TorTitle>{{ t('settings.network.title') }}</SC_TorTitle>
            <SC_TorHint>{{ t('header.networkHint') }}</SC_TorHint>
            <Segmented
              :value="net.mode"
              :options="modeOptions"
              :disabled="torOn"
              size="small"
              @change="onSelectMode"
            />
            <SC_TorStatusLine role="status">{{ netStatus }}</SC_TorStatusLine>
          </SC_NetBlock>
          <SC_TorDivider />
        </template>

        <SC_TorRow>
          <SC_TorTitle>Tor <HelpLink topic="tor" /></SC_TorTitle>
          <Switch
            :checked="enabled"
            :disabled="pending || (!available && !enabled)"
            aria-label="Tor"
            @click="onToggleSwitch"
          />
        </SC_TorRow>

        <SC_TorStatusLine role="status" aria-atomic="true">{{ statusLine }}</SC_TorStatusLine>
        <SC_TorInlineActions
          v-if="
            !pending && enabled && (status === 'failed' || (stalled && status === 'bootstrapping'))
          "
        >
          <Button size="small" @click="onRetry">{{ t('header.torRetry') }}</Button>
        </SC_TorInlineActions>
        <SC_TorHint v-if="countryLine">{{ countryLine }}</SC_TorHint>
        <SC_TorWarning role="status" v-if="!pending && stalled && status === 'bootstrapping'">
          {{ t('header.torStalledHint') }}
        </SC_TorWarning>
        <SC_TorHint v-if="variant === 'ready'">{{ t('header.torServiceHint') }}</SC_TorHint>
        <SC_TorHint v-if="enabled && !routeProblem">
          {{ mediaHint }}
        </SC_TorHint>

        <SC_TorProgressOuter
          v-if="showProgress"
          role="progressbar"
          :aria-label="statusLine"
          :aria-valuenow="Math.round(progressPct)"
        >
          <SC_TorProgressInner :pct="progressPct" />
        </SC_TorProgressOuter>

        <SC_TorBridgeBlock v-if="available && !routeProblem">
          <SC_TorBridgeTitle>{{ t('header.torBridges') }}</SC_TorBridgeTitle>
          <RadioGroup
            :value="localKind"
            @change="(value: RadioValue) => onSelectKind(value as TorBridgeKind)"
          >
            <SC_TorRadioColumn>
              <Radio value="auto">{{ t('header.torBridgesAuto') }}</Radio>
              <Radio value="none">{{ t('header.torBridgesNone') }}</Radio>
              <Radio value="snowflake">Snowflake</Radio>
              <Radio value="obfs4">{{ t('header.torBridgesObfs4') }}</Radio>
              <Radio value="meek">{{ t('header.torBridgesMeek') }}</Radio>
              <Radio value="custom">{{ t('header.torBridgesCustom') }}</Radio>
            </SC_TorRadioColumn>
          </RadioGroup>
          <SC_TorHint v-if="localKind === 'auto'">{{ t('header.torBridgesAutoHint') }}</SC_TorHint>
          <template v-if="localKind === 'custom'">
            <SC_TorTextarea
              :aria-label="t('header.torBridgesCustom')"
              spellcheck="false"
              :value="localCustom"
              :placeholder="CUSTOM_PLACEHOLDER"
              @focus="onBridgeFocus"
              @blur="onBridgeFocus"
              @input="onCustomTextareaInput"
            />
            <SC_TorHint>{{ t('header.torBridgesCustomHint') }}</SC_TorHint>
            <SC_TorInlineActions>
              <Button
                size="small"
                :loading="requesting"
                :disabled="!available || bridgeBusy"
                @click="onRequestBridges"
              >
                {{ t('header.torRequestBridges') }}
              </Button>
            </SC_TorInlineActions>
            <SC_TorWarning v-if="rejectedBridges.length && !dirty">
              {{ t('header.torBridgesRejected', { n: rejectedBridges.length }) }}
            </SC_TorWarning>
          </template>
          <SC_TorHint v-if="localKind === 'custom' || localKind === 'auto'">{{
            bridgeRouteHint
          }}</SC_TorHint>
          <SC_TorHint role="status" v-if="requesting">{{ bridgeProgress }}</SC_TorHint>
          <SC_TorHint role="status" v-else-if="requestNote">{{ requestNote }}</SC_TorHint>
          <SC_TorActions>
            <Button
              size="small"
              type="primary"
              :disabled="pending || !dirty || requesting || applying"
              @click="onApplyBridges"
            >
              {{ t('header.apply') }}
            </Button>
          </SC_TorActions>
          <SC_TorHint> {{ t('header.torBridgesRestartHint') }} </SC_TorHint>
        </SC_TorBridgeBlock>

        <SC_TorHint v-if="!available && !enabled && !builtin">
          {{ t('header.torDesktopOnly') }}
        </SC_TorHint>
      </SC_TorMenu>
    </template>
  </Dropdown>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Dropdown from '@/components/dropdown'
import Radio, { RadioGroup, type RadioValue } from '@/components/radio'
import Segmented from '@/components/segmented'
import Switch from '@/components/switch'
import Button from '@/components/button'
import { ICON_SIZE_XL } from '@/styles/icon-styles'
import {
  SafetyOutlined,
  LoadingOutlined,
  WarningFilled,
  CheckCircleFilled,
} from '@/components/icons'
import {
  SC_TorWrapper,
  SC_TorMenu,
  SC_TorRow,
  SC_TorTitle,
  SC_TorBridgeTitle,
  SC_TorStatusLine,
  SC_TorProgressOuter,
  SC_TorProgressInner,
  SC_TorBridgeBlock,
  SC_TorTextarea,
  SC_TorActions,
  SC_TorHint,
  SC_TorRadioColumn,
  SC_TorInlineActions,
  SC_TorWarning,
  SC_NetBlock,
  SC_TorDivider,
} from './styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { vKeyActivate } from '@/helpers/a11y/key-activate'
import type { TorBridgeKind } from '@/stores/tor-store'
import { useTorControls } from '@/features/settings/use-tor-controls'
const {
  t,
  visible,
  variant,
  statusLine,
  mediaHint,
  pending,
  onTriggerClick,
  direct,
  net,
  modeOptions,
  torOn,
  onSelectMode,
  netStatus,
  enabled,
  available,
  routeProblem,
  onToggleSwitch,
  status,
  onRetry,
  countryLine,
  stalled,
  builtin,
  showProgress,
  progressPct,
  localKind,
  onSelectKind,
  localCustom,
  CUSTOM_PLACEHOLDER,
  onBridgeFocus,
  onCustomTextareaInput,
  requesting,
  bridgeRouteHint,
  bridgeProgress,
  bridgeBusy,
  applying,
  onRequestBridges,
  requestNote,
  rejectedBridges,
  dirty,
  onApplyBridges,
} = useTorControls(
  (o) => Modal.info(o),
  (o) => Modal.confirm(o)
)
</script>
