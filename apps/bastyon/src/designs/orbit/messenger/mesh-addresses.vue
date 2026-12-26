<script setup lang="ts">
import { useMeshAddresses } from '@/features/messenger/room/use-mesh-addresses'
import OrbitButton from '../controls/orbit-button.vue'
const { t, store, busy, confirm, key, date, change, toggle, toggleBlock, routes } =
  useMeshAddresses()
</script>
<template>
  <div class="mesh-addresses">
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
          <OrbitButton type="button" :disabled="busy || !row.enabled" @click="change(row)">{{
            confirm === key(row) ? t('mesh.route.confirm') : t('mesh.route.' + row.action)
          }}</OrbitButton>
          <OrbitButton v-if="confirm === key(row)" type="button" @click="confirm = ''">{{
            t('messenger.cancel')
          }}</OrbitButton>
          <span v-if="!row.enabled">{{ t('mesh.route.matrixOnly') }}</span>
        </template>
        <OrbitButton
          v-if="row.action === 'forget' && row.net === 'lxmf'"
          type="button"
          :disabled="busy"
          @click="toggleBlock(row)"
        >
          {{ t(routes.blockedDest(row.dest) ? 'messenger.unblockUser' : 'messenger.blockUser') }}
          LXMF
        </OrbitButton>
        <div v-if="row.canEnable || row.automatic">
          <label
            ><input type="checkbox" :checked="row.automatic" @change="toggle(row)" />
            {{ t('mesh.route.auto', { net: t('mesh.networks.' + row.net) }) }}</label
          >
        </div>
      </div>
    </details>
  </div>
</template>
