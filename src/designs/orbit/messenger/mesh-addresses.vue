<script setup lang="ts">
import { useMeshAddresses } from '@/features/messenger/room/use-mesh-addresses'
import OrbitButton from '../controls/orbit-button.vue'
const { t, store, busy, confirm, key, date, change } = useMeshAddresses()
</script>
<template>
  <div class="mesh-addresses">
    <details data-testid="mesh-addresses" @toggle="confirm = ''">
      <summary>{{ t('mesh.route.addresses') }}</summary>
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
      </div>
    </details>
  </div>
</template>
