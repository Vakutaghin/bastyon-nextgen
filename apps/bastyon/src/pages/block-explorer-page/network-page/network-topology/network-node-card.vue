<template>
  <SC_NodeCard :aria-label="title">
    <SC_NodeCardHead>
      <SC_NodeCardTitle>
        {{ title }}
        <small v-if="subtitle">{{ subtitle }}</small>
      </SC_NodeCardTitle>
      <SC_NodeCardClose
        v-if="pinned"
        type="button"
        :aria-label="t('explorerNetwork.close')"
        @click="emit('close')"
      >
        ×
      </SC_NodeCardClose>
    </SC_NodeCardHead>

    <!-- Вы -->
    <template v-if="spec.kind === 'me'">
      <SC_NodeCardRows>
        <dt>{{ t('explorerNetwork.card.connection') }}</dt>
        <dd>{{ torLabel }}</dd>
        <dt>{{ t('explorerNetwork.card.proxyNow') }}</dt>
        <dd>{{ currentProxy ?? t('explorerPage.em') }}</dd>
      </SC_NodeCardRows>
      <SC_NodeCardNote>{{ t('explorerNetwork.card.meNote') }}</SC_NodeCardNote>
    </template>

    <!-- Прокси -->
    <template v-else-if="spec.kind === 'proxy' && proxy">
      <SC_NodeCardRows>
        <dt>{{ t('explorerNetwork.card.state') }}</dt>
        <dd>
          {{ proxy.ok ? t('explorerNetwork.card.proxyOk') : t('explorerNetwork.card.proxyDown') }}
        </dd>
        <template v-if="proxy.ok">
          <dt>{{ t('explorerNetwork.card.ping') }}</dt>
          <dd>{{ ms(proxy.latencyMs) }}</dd>
          <dt>
            {{ t('explorerNetwork.card.apps') }}
            <InfoTooltip :text="t('explorerNetwork.tips.apps')" />
          </dt>
          <dd>{{ appsLabel }}</dd>
          <dt>{{ t('explorerNetwork.card.rps') }}</dt>
          <dd>
            {{
              proxy.rps !== undefined
                ? t('explorerNetwork.card.rpsValue', { n: proxy.rps })
                : t('explorerPage.em')
            }}
          </dd>
          <dt>{{ t('explorerNetwork.card.pool') }}</dt>
          <dd>
            {{
              t('explorerNetwork.card.poolValue', {
                pool: proxy.pool.length,
                known: proxy.known ?? '—',
              })
            }}
          </dd>
          <dt>{{ t('explorerNetwork.card.bestNode') }}</dt>
          <dd>{{ proxy.bestNode ?? t('explorerPage.em') }}</dd>
          <dt v-if="proxy.startedAt">{{ t('explorerNetwork.card.proxyUp') }}</dt>
          <dd v-if="proxy.startedAt">{{ sinceLabel(Date.parse(proxy.startedAt) / 1000) }}</dd>
        </template>
      </SC_NodeCardRows>
      <SC_NodeCardNote>
        {{
          isCurrent ? t('explorerNetwork.card.proxyCurrent') : t('explorerNetwork.card.proxyNote')
        }}
      </SC_NodeCardNote>
    </template>

    <!-- Нода -->
    <template v-else-if="row">
      <SC_NodeCardRows>
        <dt>{{ t('explorerNetwork.card.state') }}</dt>
        <dd>{{ syncLabel }}</dd>
        <dt>{{ t('explorerNetwork.card.version') }}</dt>
        <dd>{{ row.version ?? t('explorerPage.em') }}</dd>
        <dt>{{ t('explorerNetwork.card.height') }}</dt>
        <dd>{{ row.height ? `#${formatExplorerNumber(row.height)}` : t('explorerPage.em') }}</dd>
        <dt>
          {{ t('explorerNetwork.card.kind') }}
          <InfoTooltip :text="t('explorerNetwork.tips.kind')" />
        </dt>
        <dd>{{ t(`explorerNetwork.kind.${row.kind}`) }}</dd>
        <dt>
          {{ t('explorerNetwork.card.access') }}
          <InfoTooltip :text="t('explorerNetwork.tips.access')" />
        </dt>
        <dd>
          {{ row.listening ? t('explorerNetwork.access.open') : t('explorerNetwork.access.nat') }}
        </dd>
        <dt>{{ t('explorerNetwork.card.links') }}</dt>
        <dd>{{ formatExplorerNumber(row.degree) }}</dd>
        <template v-if="row.onlineSince">
          <dt>
            {{ t('explorerNetwork.card.online') }}
            <InfoTooltip :text="t('explorerNetwork.tips.online')" />
          </dt>
          <dd>{{ sinceLabel(row.onlineSince) }}</dd>
        </template>
        <template v-if="row.clockOffset">
          <dt>{{ t('explorerNetwork.card.clock') }}</dt>
          <dd>{{ t('explorerNetwork.card.clockValue', { n: Math.abs(row.clockOffset) }) }}</dd>
        </template>
        <template v-if="row.proxies.length">
          <dt>
            {{ t('explorerNetwork.card.inPool') }}
            <InfoTooltip :text="t('explorerNetwork.tips.pool')" />
          </dt>
          <dd>{{ row.proxies.map(shortProxy).join(', ') }}</dd>
          <dt>{{ t('explorerNetwork.card.appsHere') }}</dt>
          <dd>{{ formatExplorerNumber(row.users) }}</dd>
          <template v-if="row.successPercent !== undefined">
            <dt>{{ t('explorerNetwork.card.answers') }}</dt>
            <dd>
              {{
                t('explorerNetwork.card.answersValue', {
                  percent: row.successPercent,
                  ms: row.avgMs ?? '—',
                })
              }}
            </dd>
          </template>
        </template>
      </SC_NodeCardRows>
      <SC_NodeCardNote v-if="!row.answered && !row.listening">{{
        t('explorerNetwork.card.natNote')
      }}</SC_NodeCardNote>
      <SC_NodeCardActions v-if="pinned && neighborsShown">
        <SC_NodeCardAction type="button" @click="emit('focus', spec.id)">
          {{ t('explorerNetwork.card.centerOn') }}
        </SC_NodeCardAction>
      </SC_NodeCardActions>
    </template>
  </SC_NodeCard>
</template>

<script setup lang="ts">
import { type TopoNodeSpec } from '@/services/network-map/topology-model'
import InfoTooltip from '../../components/shared/info-tooltip.vue'
import { formatExplorerNumber } from '../../components/shared/format-explorer'
import {
  SC_NodeCard,
  SC_NodeCardHead,
  SC_NodeCardTitle,
  SC_NodeCardClose,
  SC_NodeCardRows,
  SC_NodeCardNote,
  SC_NodeCardActions,
  SC_NodeCardAction,
} from './network-topology.styled'
import { useNodeCard } from '@/features/explorer/network/use-node-card'
const p = defineProps<{
  spec: TopoNodeSpec
  tip: number
  /** Карточку закрепили щелчком: появляется крестик. */
  pinned: boolean
  currentProxy: string | null
}>()

const emit = defineEmits<{ close: []; focus: [id: string] }>()

const {
  t,
  row,
  proxy,
  isCurrent,
  neighborsShown,
  title,
  subtitle,
  syncLabel,
  appsLabel,
  torLabel,
  ms,
  sinceLabel,
  shortProxy,
} = useNodeCard(p)
</script>
