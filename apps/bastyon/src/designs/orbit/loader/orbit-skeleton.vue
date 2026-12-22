<script setup lang="ts">
import { SC_Skeleton } from './styled'

withDefaults(defineProps<{ rows?: number }>(), { rows: 3 })
</script>

<template>
  <SC_Skeleton aria-hidden="true">
    <div v-for="row in rows" :key="row"><i /><i /><i /></div>
  </SC_Skeleton>
</template>
