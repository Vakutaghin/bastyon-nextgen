<template>
  <SC_ExplorerWork>
    <SC_ExplorerPage>
      <ExplorerHeader />

      <SC_NetGrid>
        <SC_NetStats>
          <SC_StatCard v-for="stat in stats" :key="stat.key">
            <SC_StatCardLabel>
              {{ t(`explorerNetwork.stats.${stat.key}`) }}
              <InfoTooltip :text="t(`explorerNetwork.tips.${stat.key}`)" />
            </SC_StatCardLabel>
            <SC_StatCardValue>{{ hasMap ? stat.value : t('explorerPage.em') }}</SC_StatCardValue>
            <SC_StatCardHint>{{ hasMap ? stat.hint : ' ' }}</SC_StatCardHint>
          </SC_StatCard>
        </SC_NetStats>

        <SC_SectionCard>
          <SC_SectionHeader>
            <SC_NetCardTitleRow>
              <SC_SectionTitle>{{ t('explorerNetwork.mapTitle') }}</SC_SectionTitle>
              <InfoTooltip :text="t('explorerNetwork.tips.map')" />
            </SC_NetCardTitleRow>
          </SC_SectionHeader>
          <SC_NetCrawl>
            <SC_NetCrawlText role="status" aria-live="polite">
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
            </SC_NetCrawlText>
            <SC_NetButton
              v-if="store.crawling"
              type="button"
              class="secondary"
              @click="store.stopCrawl()"
            >
              <StopOutlined />
              {{ t('explorerNetwork.crawl.stop') }}
            </SC_NetButton>
            <SC_NetButton v-else type="button" :disabled="cooldown > 0" @click="void store.crawl()">
              <ReloadOutlined />
              {{
                cooldown > 0
                  ? t('explorerNetwork.crawl.wait', { s: Math.ceil(cooldown / 1000) })
                  : hasMap
                    ? t('explorerNetwork.crawl.refresh')
                    : t('explorerNetwork.crawl.start')
              }}
            </SC_NetButton>
            <SC_NetProgress v-if="store.crawling && store.progress" :share="progressShare" />
          </SC_NetCrawl>
          <SC_NetCardBody>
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
                <SC_NetButton type="button" @click="void store.crawl()">
                  <ReloadOutlined />
                  {{ t('explorerNetwork.crawl.start') }}
                </SC_NetButton>
              </SC_NetEmpty>
            </NetworkTopology>
          </SC_NetCardBody>
        </SC_SectionCard>

        <SC_NetTwoCols>
          <SC_SectionCard>
            <SC_SectionHeader>
              <SC_SectionTitle>{{ t('explorerNetwork.connection.title') }}</SC_SectionTitle>
            </SC_SectionHeader>
            <NetworkConnection
              :snapshot="store.snapshot"
              :revision="store.revision"
              :nodes-count="rows.length"
              :country-of="countryOf"
            />
          </SC_SectionCard>
          <SC_SectionCard>
            <SC_SectionHeader>
              <SC_SectionTitle>{{ t('explorerNetwork.breakdown.title') }}</SC_SectionTitle>
            </SC_SectionHeader>
            <NetworkBreakdown :rows="rows" :versions="versions" :percent="percent" />
          </SC_SectionCard>
        </SC_NetTwoCols>

        <SC_SectionCard v-if="hasMap">
          <SC_SectionHeader>
            <SC_NetCardTitleRow>
              <SC_SectionTitle>{{ t('explorerNetwork.countriesTitle') }}</SC_SectionTitle>
              <InfoTooltip :text="t('explorerNetwork.tips.countriesSource')" />
            </SC_NetCardTitleRow>
          </SC_SectionHeader>
          <NetworkCountries
            :countries="countries"
            :selected="selectedCountry"
            :percent="percent"
            @select="selectedCountry = $event"
          />
        </SC_SectionCard>

        <SC_SectionCard v-if="hasMap">
          <SC_SectionHeader>
            <SC_SectionTitle>{{ t('explorerNetwork.table.title') }}</SC_SectionTitle>
          </SC_SectionHeader>
          <NetworkNodesTable
            :rows="rows"
            :country="selectedCountry"
            :selected="selectedIp"
            @pick="pickNode"
            @clear-country="selectedCountry = null"
          />
        </SC_SectionCard>

        <SC_Sources>
          {{ t('explorerNetwork.sources', { date: countriesDateLabel }) }}
        </SC_Sources>
      </SC_NetGrid>
    </SC_ExplorerPage>
  </SC_ExplorerWork>
</template>

<script setup lang="ts">
import { ReloadOutlined, StopOutlined } from '@/components/icons'
import ExplorerHeader from '../components/explorer-header/explorer-header.vue'
import InfoTooltip from '../components/shared/info-tooltip.vue'
import {
  SC_ExplorerWork,
  SC_ExplorerPage,
  SC_StatCard,
  SC_StatCardLabel,
  SC_StatCardValue,
  SC_StatCardHint,
  SC_SectionCard,
  SC_SectionHeader,
  SC_SectionTitle,
} from '../block-explorer-page.styled'
import NetworkTopology from './network-topology/network-topology.vue'
import NetworkConnection from './network-connection.vue'
import NetworkBreakdown from './network-breakdown.vue'
import NetworkCountries from './network-countries.vue'
import NetworkNodesTable from './network-nodes-table.vue'
import {
  SC_NetGrid,
  SC_NetStats,
  SC_NetCrawl,
  SC_NetCrawlText,
  SC_NetButton,
  SC_NetProgress,
  SC_NetEmpty,
  SC_NetCardBody,
  SC_NetCardTitleRow,
  SC_NetTwoCols,
  SC_Sources,
} from './network-page.styled'
import { useNetworkPage } from '@/features/explorer/network/use-network-page'
defineOptions({ name: 'NetworkPage' })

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
