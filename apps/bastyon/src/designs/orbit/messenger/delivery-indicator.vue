<script setup lang="ts">
import type { DeliveryMark } from '@/features/messenger/list/delivery-mark'

defineProps<{ status: DeliveryMark }>()
</script>

<template>
  <span role="img" :title="status.title" :aria-label="status.title" :data-seen="status.done">
    <svg
      v-if="status.done || status.mark === '✓'"
      :viewBox="status.done ? '0 0 18 12' : '0 0 13 12'"
      :width="status.done ? '1.125em' : '0.8125em'"
      height="0.75em"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M1 7 4 10.5 12 1.5" />
      <path v-if="status.done" d="M8 9.4 9 10.5 17 1.5" />
    </svg>
    <template v-else>{{ status.mark }}</template>
  </span>
</template>
