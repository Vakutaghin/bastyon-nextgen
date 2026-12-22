<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { userName } from '@/services/user-names'
import { useChainInfoStore } from '@/stores/chain-info-store'
import type { ContentActor } from '@/features/explorer/cards/chain-info-data'
const { t } = useI18n()
defineProps<{ people: readonly ContentActor[] }>()
const limit = ref(40)
const store = useChainInfoStore()
</script>
<template>
  <div class="people">
    <button
      type="button"
      v-for="person in people.slice(0, limit)"
      :key="person.address"
      :title="person.address"
      @click="store.push({ kind: 'account', address: person.address })"
    >
      {{ userName(person.address, person.name) }}<b v-if="person.value"> {{ person.value }}/5</b>
    </button>
    <button type="button" v-if="people.length > limit" @click="limit += 40">
      {{ t('chainInfo.andMore', { n: people.length - limit }) }}
    </button>
  </div>
</template>
