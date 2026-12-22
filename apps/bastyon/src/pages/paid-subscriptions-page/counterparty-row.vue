<template>
  <SC_Row>
    <RouterLink :to="profileRoute" :aria-label="name">
      <Avatar :src="avatar ?? undefined" alt="" :fallback-text="name" :size="40" shape="circle" />
    </RouterLink>

    <SC_RowMain>
      <SC_RowNameLink :to="profileRoute">
        <SC_RowName>{{ name }}</SC_RowName>
      </SC_RowNameLink>
      <SC_RowMeta v-for="line in details" :key="line">{{ line }}</SC_RowMeta>
      <SC_RowWarning v-if="warning">{{ warning }}</SC_RowWarning>
    </SC_RowMain>

    <SC_Term :class="{ active: row.status.kind === 'active' }">{{ term }}</SC_Term>
    <slot />
  </SC_Row>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'
import Avatar from '@/components/avatar/avatar.vue'
import type { PaidCounterparty } from '@/helpers/paid-subscription/ledger'
import {
  SC_Row,
  SC_RowMain,
  SC_RowNameLink,
  SC_RowName,
  SC_RowMeta,
  SC_RowWarning,
  SC_Term,
} from './paid-subscriptions-page.styled'

/** Подписчик (у автора) или автор (у подписчика): срок, платежи, предупреждение. */
const props = defineProps<{
  row: PaidCounterparty
  warning?: string
}>()

import { useCounterpartyRow } from '@/features/money/subscriptions/use-counterparty-row'

const { name, avatar, profileRoute, term, details } = useCounterpartyRow(props)
</script>
