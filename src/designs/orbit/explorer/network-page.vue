<script setup lang="ts">
import { ref } from 'vue'
import { RefreshCw, Square, Network } from '@lucide/vue'
import { useExplorerWsUpdates } from '@/composables/use-explorer-ws-updates'
import { useNetworkPage } from '@/features/explorer/network/use-network-page'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Card, SC_Columns } from './styled'
import { SC_NetEmpty } from './network/network-page.styled'
import ExplorerFrame from './explorer-frame.vue'
import NetworkTopology from './network/network-topology.vue'
import NetworkConnection from './network/network-connection.vue'
import NetworkBreakdown from './network/network-breakdown.vue'
import NetworkCountries from './network/network-countries.vue'
import NetworkNodesTable from './network/network-nodes-table.vue'
import InfoTooltip from './network/info-tooltip.vue'
const { isConnected } = useExplorerWsUpdates()
const map = ref<HTMLElement>()
function focusInMap(ip: string) {
  pickNode(ip)
  map.value?.scrollIntoView({ block: 'center' })
}
const {
  t,
  store,
  countryName,
  selectedCountry,
  selectedIp,
  hasMap,
  rows,
  totals,
  countries,
  versions,
  highlight,
  countryOf,
  locateNode,
  percent,
  stats,
  takenLabel,
  countriesDateLabel,
  progressShare,
  cooldown,
  pickNode,
} = useNetworkPage()
</script>

<template>
  <ExplorerFrame :connected="isConnected" v-slot="{ detailed }">
    <SC_Card class="hero" data-testid="chain-network">
      <div class="line">
        <h2><Network :size="20" />{{ t('explorerNetwork.mapTitle') }}</h2>
        <InfoTooltip :text="t('explorerNetwork.tips.map')" />
      </div>
      <div class="facts totals network" v-if="hasMap || detailed">
        <div v-for="stat in stats" class="field" :key="stat.key">
          <small>{{ t('explorerNetwork.stats.' + stat.key) }}</small>
          <div class="between">
            <strong>{{ hasMap ? stat.value : t('explorerPage.em') }}</strong>
            <InfoTooltip :text="t('explorerNetwork.tips.' + stat.key)" />
          </div>
          <small v-if="hasMap && detailed">{{ stat.hint }}</small>
        </div>
      </div>
      <div class="between">
        <small role="status" aria-live="polite">
          <template v-if="store.crawling && store.progress && !store.progress.asked">
            {{ t('explorerNetwork.crawl.probing') }}
          </template>
          <template v-else-if="store.crawling && store.progress">
            {{
              t('explorerNetwork.crawl.progress', {
                asked: store.progress.asked,
                answered: store.progress.answered,
                queued: store.progress.queued,
                nodes: rows.length,
              })
            }}
          </template>
          <template v-else-if="store.failed">{{ t('explorerNetwork.crawl.failed') }}</template>
          <template v-else-if="hasMap">
            {{
              t('explorerNetwork.crawl.done', {
                date: takenLabel,
                seconds: Math.max(1, Math.round(store.snapshot.durationMs / 1000)),
                asked: store.snapshot.asked,
                answered: store.snapshot.answered,
              })
            }}
          </template>
          <template v-else>{{ t('explorerNetwork.crawl.never') }}</template>
        </small>
        <OrbitButton v-if="store.crawling" type="button" variant="soft" @click="store.stopCrawl()">
          <Square :size="16" />
          {{ t('explorerNetwork.crawl.stop') }}
        </OrbitButton>
        <OrbitButton v-else type="button" :disabled="cooldown > 0" @click="void store.crawl()">
          <RefreshCw :size="16" />
          {{
            cooldown > 0
              ? t('explorerNetwork.crawl.wait', { s: Math.ceil(cooldown / 1000) })
              : hasMap
                ? t('explorerNetwork.crawl.refresh')
                : t('explorerNetwork.crawl.start')
          }}
        </OrbitButton>
        <progress
          v-if="store.crawling && store.progress"
          :value="progressShare"
          max="1"
          :aria-label="t('explorerNetwork.mapTitle')"
        />
      </div>
    </SC_Card>
    <SC_Card>
      <div ref="map">
        <NetworkTopology
          ref="topologyRef"
          :snapshot="store.snapshot"
          :revision="store.revision"
          :rows="rows"
          :tip="totals.tip"
          :highlight="highlight"
          :country-name="countryName"
          :locate="locateNode"
          :cities-status="store.citiesStatus"
          @select="selectedIp = $event"
          @map="void store.resolveCities()"
        >
          <SC_NetEmpty v-if="!hasMap && !store.crawling">
            <h3>{{ t('explorerNetwork.empty.title') }}</h3>
            <p>{{ t('explorerNetwork.empty.text') }}</p>
            <OrbitButton type="button" :disabled="cooldown > 0" @click="void store.crawl()">
              <RefreshCw :size="16" />
              {{ t('explorerNetwork.crawl.start') }}
            </OrbitButton>
          </SC_NetEmpty>
        </NetworkTopology>
      </div>
    </SC_Card>
    <SC_Columns>
      <SC_Card>
        <h2>{{ t('explorerNetwork.connection.title') }}</h2>

        <NetworkConnection
          :detailed="detailed"
          :snapshot="store.snapshot"
          :revision="store.revision"
          :nodes-count="rows.length"
          :country-of="countryOf"
        />
      </SC_Card>
      <SC_Card>
        <h2>{{ t('explorerNetwork.breakdown.title') }}</h2>

        <NetworkBreakdown :rows="rows" :versions="versions" :percent="percent" />
      </SC_Card>
    </SC_Columns>

    <SC_Card v-if="hasMap">
      <div class="line">
        <h2>{{ t('explorerNetwork.countriesTitle') }}</h2>
        <InfoTooltip :text="t('explorerNetwork.tips.countriesSource')" />
      </div>

      <NetworkCountries
        :countries="countries"
        :selected="selectedCountry"
        :percent="percent"
        @select="selectedCountry = $event"
      />
    </SC_Card>

    <SC_Card v-if="hasMap">
      <h2>{{ t('explorerNetwork.table.title') }}</h2>

      <NetworkNodesTable
        :rows="rows"
        :country="selectedCountry"
        :selected="selectedIp"
        @pick="focusInMap"
        @clear-country="selectedCountry = null"
      />
    </SC_Card>

    <small>{{ t('explorerNetwork.sources', { date: countriesDateLabel }) }}</small>
  </ExplorerFrame>
</template>
