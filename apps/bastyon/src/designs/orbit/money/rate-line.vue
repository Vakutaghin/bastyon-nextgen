<script setup lang="ts">
import { useId } from 'vue'
defineProps<{ path: string; selected?: { x: number; y: number } }>()
const gradient = useId()
</script>
<template>
  <svg viewBox="0 0 600 160" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient :id="gradient" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="currentColor" stop-opacity=".23" />
        <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
      </linearGradient>
    </defs>
    <path :d="path + ' L600 160 H0 Z'" :fill="'url(#' + gradient + ')'" />
    <path
      :d="path"
      fill="none"
      stroke="currentColor"
      :stroke-width="selected ? 2.5 : 1.8"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
    <line
      v-if="selected"
      :x1="selected.x"
      :x2="selected.x"
      y1="0"
      y2="160"
      stroke="currentColor"
      stroke-dasharray="4 4"
    />
    <circle
      v-if="selected"
      :cx="selected.x"
      :cy="selected.y"
      r="5"
      fill="currentColor"
      stroke="var(--ui-bg-panel)"
      stroke-width="2"
    />
  </svg>
</template>
