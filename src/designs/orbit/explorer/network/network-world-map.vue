<template>
  <SC_Map ref="wrapRef">
    <SC_MapCanvas ref="canvasRef" aria-hidden="true" />
    <SC_MapSvg
      :viewBox="`0 0 ${width} ${height}`"
      role="group"
      :aria-label="t('explorerNetwork.mapAria')"
    >
      <SC_MapBubble
        v-for="b in bubbles"
        :key="b.code"
        :cx="b.x"
        :cy="b.y"
        :r="b.r"
        tabindex="0"
        role="button"
        :aria-label="b.label"
        :aria-pressed="selected === b.code"
        :class="{ active: selected === b.code, dimmed: !!selected && selected !== b.code }"
        @mouseenter="hover = b.code"
        @mouseleave="hover = null"
        @focus="hover = b.code"
        @blur="hover = null"
        @click="emit('select', selected === b.code ? null : b.code)"
        @keydown.enter.prevent="emit('select', selected === b.code ? null : b.code)"
        @keydown.space.prevent="emit('select', selected === b.code ? null : b.code)"
      />
      <SC_MapCount
        v-for="b in bubbles.filter((x) => x.r >= 9)"
        :key="`n-${b.code}`"
        :x="b.x"
        :y="b.y"
        aria-hidden="true"
      >
        {{ b.count }}
      </SC_MapCount>
      <g v-if="tip" :transform="`translate(${tip.x}, ${tip.y})`" aria-hidden="true">
        <SC_MapTipBox :x="tip.left" y="0" :width="tip.w" height="24" rx="6" />
        <SC_MapTipText :x="tip.left + tip.w / 2" y="16">{{ tip.text }}</SC_MapTipText>
      </g>
    </SC_MapSvg>
  </SC_Map>
</template>

<script setup lang="ts">
import type { CountShare } from '@/services/network-map/network-stats'
import {
  SC_Map,
  SC_MapCanvas,
  SC_MapSvg,
  SC_MapBubble,
  SC_MapCount,
  SC_MapTipBox,
  SC_MapTipText,
} from './network-world-map.styled'
import { useWorldMap } from '@/features/explorer/network/use-world-map'
const p = defineProps<{
  countries: CountShare<string>[]
  selected: string | null
}>()

const emit = defineEmits<{ select: [code: string | null] }>()

const { t, width, height, hover, bubbles, tip } = useWorldMap(p)
</script>
