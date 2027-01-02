<script setup lang="ts">
import { SC_Heading } from './styled'
defineProps<{ image?: string | null; title: string }>()
</script>

<template>
  <SC_Heading
    class="article-heading"
    :class="{ illustrated: !!image }"
    data-testid="article-heading"
  >
    <img v-if="image" :src="image" alt="" referrerpolicy="no-referrer" />
    <slot
      ><h2 dir="auto">{{ title }}</h2></slot
    >
  </SC_Heading>
</template>
