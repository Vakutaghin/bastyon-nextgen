<script setup lang="ts">
import { computed } from 'vue'
import { categoryIcon } from './icons'
import { SC_Icon } from './styled'

const props = defineProps<{ id: string }>()
const glyph = computed(() => categoryIcon(props.id))
</script>

<template>
  <SC_Icon :data-tone="glyph[4]" aria-hidden="true">
    <svg
      width="25"
      height="25"
      viewBox="0 0 24 24"
      stroke="currentColor"
      fill="none"
      stroke-width="1.65"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path :d="glyph[0]" />
      <path :d="glyph[1]" />
      <circle fill="currentColor" stroke="none" :cx="glyph[2]" :cy="glyph[3]" r="1.85" />
    </svg>
  </SC_Icon>
</template>
