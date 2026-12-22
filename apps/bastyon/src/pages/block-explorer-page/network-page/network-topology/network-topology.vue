<template>
  <SC_Topo ref="rootRef" :class="{ fullscreen: isFullscreen }">
    <SC_TopoToolbar>
      <SC_TopoSegmented role="radiogroup" :aria-label="t('explorerNetwork.colorBy')">
        <SC_TopoSegment
          v-for="mode in COLOR_MODES"
          :key="mode"
          type="button"
          role="radio"
          :aria-checked="colorMode === mode"
          :class="{ active: colorMode === mode }"
          @click="colorMode = mode"
        >
          {{ t(`explorerNetwork.colorMode.${mode}`) }}
        </SC_TopoSegment>
      </SC_TopoSegmented>
      <SC_TopoSegmented role="radiogroup" :aria-label="t('explorerNetwork.layoutLabel')">
        <SC_TopoSegment
          v-for="mode in LAYOUTS"
          :key="mode"
          type="button"
          role="radio"
          :aria-checked="layout === mode"
          :class="{ active: layout === mode }"
          @click="layout = mode"
        >
          {{ t(`explorerNetwork.layout.${mode}`) }}
        </SC_TopoSegment>
      </SC_TopoSegmented>
      <SC_TopoTools>
        <SC_TopoTool
          type="button"
          :title="t('explorerNetwork.zoomIn')"
          :aria-label="t('explorerNetwork.zoomIn')"
          @click="zoomBy(1.4)"
        >
          <ZoomInOutlined />
        </SC_TopoTool>
        <SC_TopoTool
          type="button"
          :title="t('explorerNetwork.zoomOut')"
          :aria-label="t('explorerNetwork.zoomOut')"
          @click="zoomBy(1 / 1.4)"
        >
          <ZoomOutOutlined />
        </SC_TopoTool>
        <SC_TopoTool
          type="button"
          :title="t('explorerNetwork.fit')"
          :aria-label="t('explorerNetwork.fit')"
          @click="fitView(true)"
        >
          <FitViewIcon />
        </SC_TopoTool>
        <SC_TopoTool
          type="button"
          :title="
            isFullscreen ? t('explorerNetwork.exitFullscreen') : t('explorerNetwork.fullscreen')
          "
          :aria-label="
            isFullscreen ? t('explorerNetwork.exitFullscreen') : t('explorerNetwork.fullscreen')
          "
          @click="toggleFullscreen"
        >
          <FullscreenExitOutlined v-if="isFullscreen" />
          <FullscreenOutlined v-else />
        </SC_TopoTool>
      </SC_TopoTools>
    </SC_TopoToolbar>

    <!-- Легенда — она же фильтр: флажок прячет группу нод или вид связей. -->
    <SC_TopoLegend role="group" :aria-label="t('explorerNetwork.legendLabel')">
      <SC_TopoLegendItem
        v-for="entry in coloring.legend"
        :key="entry.key"
        type="button"
        role="checkbox"
        :aria-checked="!hidden.has(entry.key)"
        :class="{ off: hidden.has(entry.key) }"
        @click="toggleHidden(entry.key)"
      >
        <SC_TopoCheck :color="entry.color" aria-hidden="true" />
        {{ entry.labelKey ? t(entry.labelKey) : entry.label }}
        <SC_TopoLegendCount>{{ formatExplorerNumber(entry.count) }}</SC_TopoLegendCount>
      </SC_TopoLegendItem>
      <SC_TopoLegendItem
        v-for="layer in layers"
        :key="layer.key"
        type="button"
        role="checkbox"
        :aria-checked="!hidden.has(layer.key)"
        :class="{ off: hidden.has(layer.key) }"
        @click="toggleHidden(layer.key)"
      >
        <SC_TopoCheck color="var(--ui-primary)" aria-hidden="true" />
        <SC_TopoPulse v-if="layer.key === LAYER_REQUEST" aria-hidden="true" />
        <SC_TopoLine v-else :class="layer.key === LAYER_POOL ? 'pool' : 'p2p'" aria-hidden="true" />
        {{ t(layer.labelKey) }}
      </SC_TopoLegendItem>
    </SC_TopoLegend>

    <SC_TopoStage ref="stageRef">
      <!-- Подложка карты — под холстом схемы, жесты ловит холст. -->
      <SC_TopoBaseMap v-if="isMap" aria-hidden="true">
        <div ref="baseMapRef" />
      </SC_TopoBaseMap>
      <SC_TopoCanvas
        ref="canvasRef"
        role="img"
        :aria-label="ariaLabel"
        :class="{ pointer: !!hoverId }"
        @pointermove="onPointerMove"
        @pointerleave="onPointerLeave"
        @click="onClick"
      />
      <SC_TopoEvent v-if="blockEvent" :key="blockEvent.at" role="status">
        {{ t('explorerNetwork.newBlock', { height: formatExplorerNumber(blockEvent.height) }) }}
      </SC_TopoEvent>
      <NetworkNodeCard
        v-if="cardSpec"
        :spec="cardSpec"
        :tip="tip"
        :pinned="!!selectedId"
        :current-proxy="currentProxyHost"
        @close="select(null)"
        @focus="focusNode"
      />
      <template v-if="isMap">
        <SC_TopoMapNote v-if="mapNote" role="status">{{ mapNote }}</SC_TopoMapNote>
        <SC_TopoAttribution>
          <template v-for="(source, i) in MAP_ATTRIBUTION" :key="source.href">
            {{ i ? ' · ' : '' }}
            <a :href="source.href" @click.prevent="void openExternal(source.href)">{{
              source.label
            }}</a>
          </template>
        </SC_TopoAttribution>
      </template>
      <slot />
    </SC_TopoStage>

    <SC_TopoHint>{{
      coarse ? t('explorerNetwork.hintTouch') : t('explorerNetwork.hintMouse')
    }}</SC_TopoHint>
  </SC_Topo>
</template>

<script setup lang="ts">
import {
  FitViewIcon,
  FullscreenExitOutlined,
  FullscreenOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@/components/icons'
import { openExternal } from '@/helpers/common/open-external'
import { formatExplorerNumber } from '@/features/explorer/format-explorer'
import NetworkNodeCard from './network-node-card.vue'
import { useTopology, type TopologyProps } from '@/features/explorer/network/use-topology'
import {
  SC_Topo,
  SC_TopoToolbar,
  SC_TopoSegmented,
  SC_TopoSegment,
  SC_TopoTools,
  SC_TopoTool,
  SC_TopoStage,
  SC_TopoCanvas,
  SC_TopoEvent,
  SC_TopoLegend,
  SC_TopoLegendItem,
  SC_TopoCheck,
  SC_TopoLegendCount,
  SC_TopoLine,
  SC_TopoPulse,
  SC_TopoHint,
  SC_TopoMapNote,
  SC_TopoAttribution,
  SC_TopoBaseMap,
} from './network-topology.styled'

const p = defineProps<TopologyProps>()
const emit = defineEmits<{
  select: [ip: string | null]
  /** Открыли карту — пора за таблицей городов. */
  map: []
}>()
const {
  t,
  LAYOUTS,
  colorMode,
  layout,
  isMap,
  hidden,
  hoverId,
  selectedId,
  isFullscreen,
  blockEvent,
  coarse,
  coloring,
  layers,
  toggleHidden,
  currentProxyHost,
  cardSpec,
  ariaLabel,
  zoomBy,
  fitView,
  toggleFullscreen,
  onPointerMove,
  onPointerLeave,
  onClick,
  select,
  focusNode,
  mapNote,
  LAYER_POOL,
  LAYER_REQUEST,
  COLOR_MODES,
  MAP_ATTRIBUTION,
} = useTopology(p, emit)
defineExpose({ focusNode })
</script>
