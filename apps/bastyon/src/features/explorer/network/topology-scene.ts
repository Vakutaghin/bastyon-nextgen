import { useTemplateRef, computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  zoomIdentity,
  type SimulationNodeDatum,
  type SimulationLinkDatum,
  type Simulation,
  type ZoomBehavior,
} from 'd3'
import { currentProxy } from '@/helpers/api/node-selector'
import type { NetworkSnapshot } from '@/services/network-map/network-snapshot'
import type { NodeRow } from '@/services/network-map/network-stats'
import type {
  TopoTier,
  TopoKind,
  TopoLinkKind,
  TopoNodeSpec,
} from '@/services/network-map/topology-model'
import { formatExplorerNumber } from '../format-explorer'
import type { BaseMap } from './base-map'
import type { NodePlace } from './geo-map'
import { buildColoring, type Palette, type ColorMode } from './topology-palette'
export interface TopologyProps {
  snapshot: NetworkSnapshot
  /** Меняется вместе с картой: сам снимок не реактивен. */
  revision: number
  rows: NodeRow[]
  tip: number
  /** Подсветить только эти ноды (страна из списка); null — все. */
  highlight: Set<string> | null
  countryName: (code: string) => string
  /** Место ноды для раскладки «Карта»; null — неизвестно. */
  locate: (row: NodeRow) => NodePlace | null
  /** Таблица городов: пока её нет, ноды стоят по странам. */
  citiesStatus: 'idle' | 'loading' | 'ready' | 'failed'
}
const LAYOUTS = ['rings', 'free', 'map'] as const
type Layout = (typeof LAYOUTS)[number]

/** Флажки легенды для связей и запросов — рядом с группами нод. */
export const LAYER_P2P = 'layer:p2p'
export const LAYER_POOL = 'layer:pool'
export const LAYER_REQUEST = 'layer:request'

export interface SimNode extends SimulationNodeDatum {
  id: string
  kind: TopoKind
  tier: TopoTier
  r: number
  spec: TopoNodeSpec
}
export interface SimLink extends SimulationLinkDatum<SimNode> {
  key: string
  kind: TopoLinkKind
  source: SimNode
  target: SimNode
}

interface GeoPoint {
  /** Точка города в мире карты. */
  x: number
  y: number
  /** Сдвиг ноды от точки города, px: ноды одного города не налезают друг на друга. */
  dx: number
  dy: number
}

export const FLASH_MS = 1600
export function useTopologyScene(p: TopologyProps) {
  const { t } = useI18n()
  const rootRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('rootRef')
  const stageRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('stageRef')
  const canvasRef = useTemplateRef<{ $el?: HTMLCanvasElement } | HTMLCanvasElement>('canvasRef')
  const baseMapRef = useTemplateRef<HTMLElement>('baseMapRef')
  const el = <T extends HTMLElement>(r: { $el?: T } | T | null): T | null =>
    r instanceof HTMLElement ? (r as T) : (r?.$el ?? null)

  const colorMode = ref<ColorMode>('sync')
  const layout = ref<Layout>('rings')
  const isMap = computed(() => layout.value === 'map')
  /** Что спрятано флажками легенды: ключи групп нод и видов связей. */
  const hidden = ref(new Set<string>())
  const hoverId = ref<string | null>(null)
  const selectedId = ref<string | null>(null)
  const isFullscreen = ref(false)
  const blockEvent = ref<{ height: number; at: number } | null>(null)
  const palette = shallowRef<Palette | null>(null)
  const coarse = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
  const reducedMotion =
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const nodes = new Map<string, SimNode>()
  const coloring = computed(() => {
    void p.revision
    return buildColoring(colorMode.value, p.rows, palette.value ?? FALLBACK_PALETTE, p.countryName)
  })

  const layers = computed(() => [
    { key: LAYER_P2P, labelKey: 'explorerNetwork.legendP2p' },
    ...(isMap.value ? [] : [{ key: LAYER_POOL, labelKey: 'explorerNetwork.legendPool' }]),
    { key: LAYER_REQUEST, labelKey: 'explorerNetwork.legendRequest' },
  ])

  function toggleHidden(key: string): void {
    const next = new Set(hidden.value)
    if (!next.delete(key)) next.add(key)
    hidden.value = next
  }

  /** Нода не спрятана флажком легенды. Вы и прокси видны всегда. */
  function shown(n: SimNode): boolean {
    return n.kind !== 'node' || !hidden.value.has(coloring.value.groupOf(n.spec.row!))
  }

  const FALLBACK_PALETTE: Palette = {
    primary: '#2b7fff',
    success: '#00c16a',
    warning: '#f0b100',
    error: '#fb2c36',
    info: '#2b7fff',
    violet: '#8e51ff',
    pink: '#f6339a',
    text: '#0f172b',
    textMuted: '#62748e',
    textDimmed: '#90a1b9',
    border: '#cad5e2',
    bg: '#fff',
    font: 'sans-serif',
  }

  const currentProxyHost = ref(currentProxy()?.host ?? null)

  const cardSpec = computed<TopoNodeSpec | null>(() => {
    void p.revision
    const id = selectedId.value ?? hoverId.value
    return id ? (nodes.get(id)?.spec ?? null) : null
  })

  const ariaLabel = computed(() =>
    t('explorerNetwork.topologyAria', {
      nodes: formatExplorerNumber(p.rows.length),
      links: formatExplorerNumber(p.snapshot.links.size),
    })
  )

  return {
    p,
    t,
    LAYOUTS,
    rootRef,
    stageRef,
    canvasRef,
    baseMapRef,
    el,
    colorMode,
    layout,
    isMap,
    hidden,
    hoverId,
    selectedId,
    isFullscreen,
    blockEvent,
    palette,
    coarse,
    reducedMotion,
    nodes,
    coloring,
    layers,
    toggleHidden,
    shown,
    currentProxyHost,
    cardSpec,
    ariaLabel,
    links: [] as SimLink[],
    neighbors: new Map<string, Set<string>>(),
    simulation: null as Simulation<SimNode, SimLink> | null,
    zoomBehavior: null as ZoomBehavior<HTMLCanvasElement, unknown> | null,
    transform: zoomIdentity,
    userMoved: false,
    width: 0,
    height: 0,
    flashAt: 0,
    flashing: new Map<string, number>(),
    baseMap: null as BaseMap | null,
    geo: new Map<string, GeoPoint>(),
    onScreen: new Map<string, { x: number; y: number }>(),
  }
}
export type Scene = ReturnType<typeof useTopologyScene>
