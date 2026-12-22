<template>
  <div>
    <SC_TableTools>
      <SC_TableSearch
        v-model="query"
        type="search"
        :placeholder="t('explorerNetwork.table.search')"
        :aria-label="t('explorerNetwork.table.search')"
      />
      <SC_Chip
        type="button"
        :class="{ active: onlyOpen }"
        :aria-pressed="onlyOpen"
        @click="onlyOpen = !onlyOpen"
      >
        {{ t('explorerNetwork.table.onlyOpen') }}
      </SC_Chip>
      <SC_Chip
        type="button"
        :class="{ active: onlyPool }"
        :aria-pressed="onlyPool"
        @click="onlyPool = !onlyPool"
      >
        {{ t('explorerNetwork.table.onlyPool') }}
      </SC_Chip>
      <SC_Chip v-if="country" type="button" class="active" @click="emit('clear-country')">
        {{ countryLabel(country) }} ×
      </SC_Chip>
    </SC_TableTools>

    <SC_TableScroll tabindex="0">
      <SC_Table>
        <thead>
          <tr>
            <th
              v-for="col in COLUMNS"
              :key="col.key"
              :class="[col.class, { sorted: sortKey === col.key }]"
              :aria-sort="ariaSort(col.key)"
            >
              <button type="button" @click="sortBy(col.key)">
                {{ t(`explorerNetwork.table.col.${col.key}`) }}
                <template v-if="sortKey === col.key">{{ sortDesc ? '↓' : '↑' }}</template>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in visible"
            :key="row.ip"
            class="clickable"
            :class="{ active: row.ip === selected }"
            tabindex="0"
            @click="emit('pick', row.ip)"
            @keydown.enter.prevent="emit('pick', row.ip)"
          >
            <td class="mono">{{ row.ip }}</td>
            <td>{{ row.country ? countryLabel(row.country) : t('explorerPage.em') }}</td>
            <td>{{ row.version ?? t('explorerPage.em') }}</td>
            <td class="hide-mobile">{{ t(`explorerNetwork.kind.${row.kind}`) }}</td>
            <td>
              <SC_Tag :color="syncColor(row)">{{ syncText(row) }}</SC_Tag>
            </td>
            <td class="hide-mobile">
              {{
                row.listening
                  ? t('explorerNetwork.access.openShort')
                  : t('explorerNetwork.access.natShort')
              }}
            </td>
            <td class="num">{{ formatExplorerNumber(row.degree) }}</td>
            <td class="num hide-mobile">
              {{ row.proxies.length ? formatExplorerNumber(row.users) : t('explorerPage.em') }}
            </td>
            <td class="muted hide-mobile">
              {{ row.onlineSince ? formatTimeAgo(row.onlineSince) : t('explorerPage.em') }}
            </td>
          </tr>
        </tbody>
      </SC_Table>
    </SC_TableScroll>

    <SC_TableFooter>
      <span>{{
        t('explorerNetwork.table.shown', { shown: visible.length, total: filtered.length })
      }}</span>
      <OrbitButton
        v-if="visible.length < filtered.length"
        type="button"
        variant="soft"
        @click="limit += PAGE"
      >
        {{ t('explorerNetwork.table.more') }}
      </OrbitButton>
    </SC_TableFooter>
  </div>
</template>

<script setup lang="ts">
import OrbitButton from '../../controls/orbit-button.vue'
import { formatTimeAgo } from '@/helpers/common/date-formatter'
import { type NodeRow } from '@/services/network-map/network-stats'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import {
  SC_TableTools,
  SC_TableSearch,
  SC_Chip,
  SC_TableScroll,
  SC_Table,
  SC_Tag,
  SC_TableFooter,
} from './nodes-table.styled'
import { useNodesTable } from '@/features/explorer/network/use-nodes-table'
const p = defineProps<{
  rows: NodeRow[]
  country: string | null
  selected: string | null
}>()

const emit = defineEmits<{ pick: [ip: string]; 'clear-country': [] }>()

const {
  t,
  countryLabel,
  COLUMNS,
  PAGE,
  query,
  onlyOpen,
  onlyPool,
  sortKey,
  sortDesc,
  limit,
  syncText,
  syncColor,
  filtered,
  visible,
  sortBy,
  ariaSort,
} = useNodesTable(p)
</script>
