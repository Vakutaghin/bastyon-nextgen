<script setup lang="ts">
import { useMeshAddresses } from '@/features/messenger/room/use-mesh-addresses'
import { SC_MeshRouteBar, SC_MeshRouteAction } from './mesh-route-bar.styled'
const { t, store, busy, confirm, key, date, change, toggle, toggleBlock, routes } =
  useMeshAddresses()
</script>
<template>
  <SC_MeshRouteBar>
    <details data-testid="mesh-addresses" @toggle="confirm = ''">
      <summary>{{ t('mesh.route.addresses') }}</summary>
      <span v-if="routes.unsaved" role="alert">{{ t('mesh.route.unsaved') }}</span>
      <div v-for="row in store.meshAddresses" :key="key(row)">
        <strong>{{ t('mesh.networks.' + row.net) }}</strong> - {{ t('mesh.route.' + row.kind) }} -
        {{ date(row.ts) }}
        <div v-if="row.dest">
          <code>{{ row.dest }}</code>
        </div>
        <template v-if="row.action">
          <SC_MeshRouteAction type="button" :disabled="busy || !row.enabled" @click="change(row)">{{
            confirm === key(row) ? t('mesh.route.confirm') : t('mesh.route.' + row.action)
          }}</SC_MeshRouteAction>
          <SC_MeshRouteAction v-if="confirm === key(row)" type="button" @click="confirm = ''">{{
            t('messenger.cancel')
          }}</SC_MeshRouteAction>
          <span v-if="!row.enabled">{{ t('mesh.route.matrixOnly') }}</span>
        </template>
        <SC_MeshRouteAction
          v-if="row.action === 'forget' && row.net === 'lxmf'"
          type="button"
          :disabled="busy"
          @click="toggleBlock(row)"
        >
          {{ t(routes.blockedDest(row.dest) ? 'messenger.unblockUser' : 'messenger.blockUser') }}
          LXMF
        </SC_MeshRouteAction>
        <div v-if="row.canEnable || row.automatic">
          <label
            ><input type="checkbox" :checked="row.automatic" @change="toggle(row)" />
            {{ t('mesh.route.auto', { net: t('mesh.networks.' + row.net) }) }}</label
          >
        </div>
      </div>
    </details>
  </SC_MeshRouteBar>
</template>
