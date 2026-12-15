<script setup lang="ts">
import type { UserMark } from '@/helpers/profile/user-mark'
import AccountSummary from '../controls/account-summary.vue'
import { SC_Row } from './styled'
defineProps<{
  title: string
  detail?: string
  image?: string | null
  mark?: UserMark | null
}>()
</script>
<template>
  <SC_Row type="button" data-result>
    <AccountSummary :title="title" :detail="detail" :image="image" :mark="mark">
      <template v-if="$slots.icon" #icon><slot name="icon" /></template>
    </AccountSummary>
    <slot />
  </SC_Row>
</template>
