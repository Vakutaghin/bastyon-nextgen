<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>
        {{ t('mesh.rns.network.title') }}
        <SC_MeshCount>{{ paths.length }}</SC_MeshCount>
      </SC_MeshCardTitle>
      <Button variant="soft" :busy="loading" @click="refresh">
        {{ t('mesh.rns.network.refresh') }}
      </Button>
    </SC_MeshCardHead>
    <SC_MeshNote>{{ t('mesh.rns.network.lead') }}</SC_MeshNote>
    <SC_MeshError v-if="error">{{ errorText(error) }}</SC_MeshError>

    <SC_NetGraph>
      <svg :viewBox="viewBox" role="img" :aria-label="t('mesh.rns.network.graph')">
        <g v-for="ring in rings" :key="ring.hops">
          <circle class="ring" :r="ring.r" />
          <text class="ring-label" :x="ring.r * 0.72 + 4" :y="ring.r * 0.72 + 4">
            {{ ring.label }}
          </text>
        </g>
        <line
          v-for="e in lines"
          :key="e.key"
          class="edge"
          :x1="e.x1"
          :y1="e.y1"
          :x2="e.x2"
          :y2="e.y2"
        />
        <g
          v-for="n in graph.nodes"
          :key="n.id"
          :class="['node', n.kind, { offline: !n.online }]"
          :transform="`translate(${n.x} ${n.y})`"
        >
          <title>{{ n.label }}</title>
          <circle :r="n.kind === 'self' ? 11 : n.kind === 'interface' ? 8 : 6" />
          <text v-if="labelled(n)" :y="n.kind === 'self' ? 26 : -11">{{ n.label }}</text>
        </g>
      </svg>
    </SC_NetGraph>
    <SC_NetLegend>
      <li v-for="kind in LEGEND" :key="kind" :class="kind">
        {{ t(`mesh.rns.network.kind.${kind}`) }}
      </li>
    </SC_NetLegend>

    <SC_MeshNote v-if="paths.length === 0 && !loading">{{
      t('mesh.rns.network.empty')
    }}</SC_MeshNote>
    <SC_MeshNote v-else-if="graph.hidden > 0">
      {{ t('mesh.rns.network.hidden', { n: graph.hidden }, graph.hidden) }}
    </SC_MeshNote>

    <SC_MeshList v-if="rows.length > 0">
      <SC_MeshItem v-for="r in rows" :key="r.dest">
        <SC_MeshItemMain>
          <SC_MeshItemName>{{ r.name }}</SC_MeshItemName>
          <SC_MeshItemMeta>{{ r.meta }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <Button
          variant="soft"
          v-if="r.aspect === 'lxmf.delivery'"
          @click="writeToLxmf(r.dest, r.peerName)"
        >
          {{ t('mesh.contacts.write') }}
        </Button>
      </SC_MeshItem>
    </SC_MeshList>
    <SC_MeshNote v-if="paths.length > rows.length">
      {{
        t('mesh.rns.network.more', { n: paths.length - rows.length }, paths.length - rows.length)
      }}
    </SC_MeshNote>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshCount,
  SC_MeshError,
  SC_MeshItem,
  SC_MeshItemMain,
  SC_MeshItemMeta,
  SC_MeshItemName,
  SC_MeshList,
  SC_MeshNote,
} from './mesh-page.styled'
import { SC_NetGraph, SC_NetLegend } from './rns-network.styled'
import { useRnsNetwork } from '@/features/mesh/use-rns-network'
const {
  LEGEND,
  t,
  errorText,
  writeToLxmf,
  paths,
  loading,
  error,
  refresh,
  graph,
  viewBox,
  rings,
  lines,
  labelled,
  rows,
} = useRnsNetwork()
</script>
