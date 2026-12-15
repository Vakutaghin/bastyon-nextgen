<template>
  <SC_PatternGrid
    ref="gridRef"
    role="img"
    :aria-label="t('appLock.patternLabel')"
    :class="{ disabled, compact }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
  >
    <svg viewBox="0 0 300 300" aria-hidden="true">
      <polyline ref="trailRef" points="" />
      <line ref="tailRef" x1="0" y1="0" x2="0" y2="0" visibility="hidden" />
    </svg>
    <SC_PatternDot v-for="i in 9" :key="i" :ref="(el) => setDot(i - 1, el)" />
  </SC_PatternGrid>
</template>

<script setup lang="ts">
import { SC_PatternDot, SC_PatternGrid } from './lock.styled'
const props = withDefaults(defineProps<{ disabled?: boolean; compact?: boolean }>(), {
  disabled: false,
  compact: false,
})
const emit = defineEmits<{ complete: [dots: number[]] }>()
import { usePatternGrid } from '@/features/settings/lock/use-pattern-grid'
const {
  t,
  setDot,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  fail,
  clear,
  clearAfterPreview,
} = usePatternGrid(props, emit)
defineExpose({ fail, clear, clearAfterPreview })
</script>
