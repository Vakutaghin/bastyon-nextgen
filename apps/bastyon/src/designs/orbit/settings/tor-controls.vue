<script setup lang="ts">
import { useTorControls } from '@/features/settings/use-tor-controls'
import OrbitSwitch from '../controls/orbit-switch.vue'
import OrbitButton from '../controls/orbit-button.vue'
import ConnectionModeSection from './connection-mode-section.vue'
import TopicLink from '../help/topic-link.vue'
import { useQuestion } from './use-question'
const ask = useQuestion()
const {
  t,
  statusLine,
  mediaHint,
  pending,
  direct,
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
} = useTorControls(ask, ask)
const modes = ['auto', 'none', 'snowflake', 'obfs4', 'meek', 'custom'] as const
</script>
<template>
  <ConnectionModeSection v-if="direct" />
  <div class="bar">
    <OrbitSwitch
      label="Tor"
      :model-value="enabled"
      :disabled="pending || (!available && !enabled)"
      @update:model-value="onToggleSwitch"
    /><TopicLink topic="tor" />
  </div>
  <p role="status" aria-atomic="true">{{ statusLine }}</p>
  <p v-if="!pending && enabled && status === 'ready'">{{ t('header.torServiceHint') }}</p>
  <OrbitButton
    v-if="!pending && enabled && (status === 'failed' || (stalled && status === 'bootstrapping'))"
    @click="onRetry"
    >{{ t('header.torRetry') }}</OrbitButton
  >
  <p v-if="countryLine">{{ countryLine }}</p>
  <p class="warning" role="status" v-if="!pending && stalled && status === 'bootstrapping'">
    {{ t('header.torStalledHint') }}
  </p>
  <p v-if="enabled && !routeProblem">
    {{ mediaHint }}
  </p>
  <progress v-if="showProgress" max="100" :value="progressPct" :aria-label="statusLine" />
  <template v-if="available && !routeProblem">
    <h3>{{ t('header.torBridges') }}</h3>
    <div class="options">
      <button
        class="choice"
        v-for="kind in modes"
        :key="kind"
        :aria-pressed="kind === localKind"
        @click="onSelectKind(kind)"
      >
        {{
          kind === 'snowflake'
            ? 'Snowflake'
            : t('header.torBridges' + kind.charAt(0).toUpperCase() + kind.slice(1))
        }}
      </button>
    </div>
    <p v-if="localKind === 'auto'">{{ t('header.torBridgesAutoHint') }}</p>
    <template v-if="localKind === 'custom'">
      <textarea
        rows="4"
        :aria-label="t('header.torBridgesCustom')"
        :value="localCustom"
        :placeholder="CUSTOM_PLACEHOLDER"
        spellcheck="false"
        @focus="onBridgeFocus"
        @blur="onBridgeFocus"
        @input="onCustomTextareaInput"
      />
      <p>{{ t('header.torBridgesCustomHint') }}</p>
      <OrbitButton
        variant="soft"
        :busy="requesting"
        :disabled="bridgeBusy"
        @click="onRequestBridges"
        >{{ t('header.torRequestBridges') }}</OrbitButton
      >
      <p class="warning" v-if="rejectedBridges.length && !dirty">
        {{ t('header.torBridgesRejected', { n: rejectedBridges.length }) }}
      </p>
    </template>
    <p v-if="localKind === 'custom' || localKind === 'auto'">{{ bridgeRouteHint }}</p>
    <p role="status" v-if="requesting">{{ bridgeProgress }}</p>
    <p role="status" v-else-if="requestNote">{{ requestNote }}</p>
    <p>{{ t('header.torBridgesRestartHint') }}</p>
    <OrbitButton :disabled="pending || !dirty || requesting || applying" @click="onApplyBridges">{{
      t('header.apply')
    }}</OrbitButton>
  </template>
  <p v-else-if="!enabled && !builtin">{{ t('header.torDesktopOnly') }}</p>
</template>
