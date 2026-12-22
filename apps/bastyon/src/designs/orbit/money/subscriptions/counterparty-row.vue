<script setup lang="ts">
import type { PaidCounterparty } from '@/helpers/paid-subscription/ledger'
import { useCounterpartyRow } from '@/features/money/subscriptions/use-counterparty-row'
import PaidAvatar from './paid-avatar.vue'
const props = defineProps<{ row: PaidCounterparty; warning?: string; unknown?: boolean }>()
const { name, profileRoute, avatar, term, details } = useCounterpartyRow(props)
</script>
<template>
  <div class="item">
    <div class="row">
      <RouterLink class="address" :to="profileRoute"
        ><PaidAvatar :name="name" :avatar="avatar" /><b>{{ name }}</b></RouterLink
      >
      <strong v-if="!unknown">{{ term }}</strong>
    </div>
    <small v-for="line in details" :key="line">{{ line }}</small>
    <p v-if="warning">{{ warning }}</p>
    <div v-if="$slots.default" class="row"><slot /></div>
  </div>
</template>
