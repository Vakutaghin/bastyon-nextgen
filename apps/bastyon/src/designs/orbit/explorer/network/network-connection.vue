<template>
  <SC_NetCardBody>
    <SC_NetCardLead>{{ t('explorerNetwork.connection.lead') }}</SC_NetCardLead>

    <SC_Path :aria-label="t('explorerNetwork.connection.pathAria')">
      <SC_PathStep>
        <b>{{ t('explorerNetwork.connection.device') }}</b>
        <span>{{
          online ? t('explorerNetwork.connection.online') : t('explorerNetwork.connection.offline')
        }}</span>
        <small>{{
          torStore.enabled ? t('explorerNetwork.card.viaTor') : t('explorerNetwork.card.direct')
        }}</small>
      </SC_PathStep>
      <SC_PathStep :class="{ live: !!last }">
        <b>
          {{ t('explorerNetwork.connection.proxy') }}
          <InfoTooltip :text="t('explorerNetwork.tips.proxy')" />
        </b>
        <span>{{ proxyHost ?? t('explorerPage.em') }}</span>
        <small v-if="last">{{ t('explorerNetwork.connection.lastAnswer', { ms: last.ms }) }}</small>
      </SC_PathStep>
      <SC_PathStep :class="{ live: !!last?.node }">
        <b>
          {{ t('explorerNetwork.connection.node') }}
          <InfoTooltip :text="t('explorerNetwork.tips.servingNode')" />
        </b>
        <span>{{ lastNode ?? t('explorerPage.em') }}</span>
        <small v-if="lastNodeCountry">{{ lastNodeCountry }}</small>
      </SC_PathStep>
      <SC_PathStep>
        <b>{{ t('explorerNetwork.connection.network') }}</b>
        <span>{{
          nodesCount
            ? t('explorerNetwork.connection.nodes', { n: formatExplorerNumber(nodesCount) })
            : t('explorerPage.em')
        }}</span>
        <small>{{ t('explorerNetwork.connection.networkHint') }}</small>
      </SC_PathStep>
    </SC_Path>

    <SC_SubTitle>
      {{ t('explorerNetwork.pin.title') }}
      <InfoTooltip :text="t('explorerNetwork.pin.lead')" />
    </SC_SubTitle>
    <SC_PinList role="radiogroup" :aria-label="t('explorerNetwork.pin.title')">
      <SC_PinOption :class="{ active: !preferredNode }">
        <input type="radio" name="explorer-node" :checked="!preferredNode" @change="pick(null)" />
        {{ t('explorerNetwork.pin.auto') }}
      </SC_PinOption>
      <SC_PinOption
        v-for="node in availableNodes"
        :key="`${node.host}:${node.port}`"
        :class="{ active: isPinned(node) }"
      >
        <input type="radio" name="explorer-node" :checked="isPinned(node)" @change="pick(node)" />
        {{ node.host }}
      </SC_PinOption>
    </SC_PinList>

    <details :open="detailed" data-testid="network-proxies">
      <summary>{{ t('explorerNetwork.connection.proxiesTitle') }} ({{ proxies.length }})</summary>
      <small>{{ t('explorerNetwork.tips.apps') }}</small>
      <SC_ShareList>
        <SC_ProxyRow v-for="proxy in proxies" :key="proxy.host">
          <SC_Dot
            :color="
              proxy.ok
                ? 'var(--ui-success)'
                : proxy.checked
                  ? 'var(--ui-error)'
                  : 'var(--ui-text-dimmed)'
            "
          />
          <SC_ProxyName>
            {{ proxy.host }}
            <em v-if="proxy.host === proxyHost">{{
              t('explorerNetwork.connection.youAreHere')
            }}</em>
          </SC_ProxyName>
          <SC_ProxyMeta>{{ proxy.meta }}</SC_ProxyMeta>
          <small v-if="proxy.note">{{ proxy.note }}</small>
        </SC_ProxyRow>
      </SC_ShareList>
    </details>
  </SC_NetCardBody>
</template>

<script setup lang="ts">
import { type NetworkSnapshot } from '@/services/network-map/network-snapshot'
import InfoTooltip from './info-tooltip.vue'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import {
  SC_NetCardBody,
  SC_NetCardLead,
  SC_Path,
  SC_PathStep,
  SC_SubTitle,
  SC_ShareList,
  SC_ProxyRow,
  SC_Dot,
  SC_ProxyName,
  SC_ProxyMeta,
  SC_PinList,
  SC_PinOption,
} from './network-page.styled'
import { useConnection } from '@/features/explorer/network/use-connection'
const p = defineProps<{
  detailed: boolean
  snapshot: NetworkSnapshot
  revision: number
  nodesCount: number
  countryOf: (ip: string) => string | null | undefined
}>()

const {
  t,
  torStore,
  preferredNode,
  availableNodes,
  online,
  last,
  proxyHost,
  lastNode,
  lastNodeCountry,
  proxies,
  isPinned,
  pick,
} = useConnection(p)
</script>
