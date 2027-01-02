<template>
  <SC_MeshCard>
    <SC_MeshCardHead>
      <SC_MeshCardTitle>{{ t('mesh.rns.propagation.title') }}</SC_MeshCardTitle>
      <Button
        variant="soft"
        v-if="config.propagationNode"
        :busy="syncing"
        :disabled="choosing || syncing || status !== 'running'"
        @click="sync"
      >
        {{ t('mesh.rns.propagation.sync') }}
      </Button>
    </SC_MeshCardHead>

    <SC_MeshNote>{{ t('mesh.rns.propagation.lead') }}</SC_MeshNote>
    <SC_MeshField v-if="config.propagationNode">
      {{ t('mesh.rns.propagation.schedule') }}
      <UiSelect
        v-model:value="interval"
        :disabled="choosing"
        :options="[
          { value: 0, label: t('mesh.rns.propagation.manual') },
          ...DELIVERY_MINUTES.map((n) => ({
            value: n,
            label: t('mesh.rns.propagation.every', { n }),
          })),
        ]"
      />
    </SC_MeshField>
    <SC_MeshNote v-if="syncText" role="status">{{ syncText }}</SC_MeshNote>

    <SC_MeshNote v-if="propagationNodes.length === 0 && !config.propagationNode">
      {{ t('mesh.rns.propagation.empty') }}
    </SC_MeshNote>
    <SC_MeshList v-else>
      <SC_MeshItem v-if="config.propagationNode && !heard(config.propagationNode)">
        <SC_MeshItemMain>
          <SC_MeshItemName>{{ config.propagationNode.slice(0, 12) }}</SC_MeshItemName>
          <SC_MeshItemMeta>{{ t('mesh.rns.propagation.chosen') }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <Button variant="soft" :disabled="choosing || syncing" @click="choose(null)">{{
          t('mesh.channels.remove')
        }}</Button>
      </SC_MeshItem>
      <SC_MeshItem v-for="p in propagationNodes" :key="p.dest">
        <SC_MeshItemMain>
          <SC_MeshItemName>
            {{ p.name || p.dest.slice(0, 12) }}
            <SC_MeshBadge v-if="p.dest === config.propagationNode">
              {{ t('mesh.rns.propagation.chosen') }}
            </SC_MeshBadge>
          </SC_MeshItemName>
          <SC_MeshItemMeta>{{ p.dest.slice(0, 12) }}</SC_MeshItemMeta>
        </SC_MeshItemMain>
        <Button
          variant="soft"
          v-if="p.dest !== config.propagationNode"
          :disabled="choosing || syncing"
          @click="choose(p.dest)"
        >
          {{ t('mesh.rns.propagation.use') }}
        </Button>
        <Button variant="soft" v-else :disabled="choosing || syncing" @click="choose(null)">{{
          t('mesh.channels.remove')
        }}</Button>
      </SC_MeshItem>
    </SC_MeshList>
  </SC_MeshCard>
</template>

<script setup lang="ts">
import UiSelect from '@/ui/select'
import Button from '../controls/orbit-button.vue'
import {
  SC_MeshBadge,
  SC_MeshField,
  SC_MeshCard,
  SC_MeshCardHead,
  SC_MeshCardTitle,
  SC_MeshItem,
  SC_MeshItemMain,
  SC_MeshItemMeta,
  SC_MeshItemName,
  SC_MeshList,
  SC_MeshNote,
} from './mesh-page.styled'
import { useRnsPropagation } from '@/features/mesh/use-rns-propagation'
const {
  t,
  config,
  interval,
  DELIVERY_MINUTES,
  choosing,
  propagationNodes,
  status,
  syncing,
  syncText,
  heard,
  choose,
  sync,
} = useRnsPropagation()
</script>
