import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import {
  select as d3select,
  zoom as d3zoom,
  zoomIdentity,
  forceSimulation,
  type ZoomTransform,
} from 'd3'
import { useTheme } from '@/composables/use-theme'
import { onRpcTraffic } from '@/helpers/api/rpc-traffic'
import { wsService } from '@/blockchain/ws/ws-service'
import { COLOR_MODES, readPalette } from './topology-palette'
import { MAP_ATTRIBUTION } from './geo-map'
import {
  useTopologyScene,
  LAYER_REQUEST,
  LAYER_POOL,
  type SimNode,
  type SimLink,
  type TopologyProps,
} from './topology-scene'
import { createLayout } from './topology-layout'
import { useTopologyMap } from './topology-map'
import { useTopologyDrawing } from './topology-drawing'
export type { TopologyProps }
export function useTopology(
  p: TopologyProps,
  emit: ((e: 'map') => void) & ((e: 'select', id: string | null) => void)
) {
  const scene = useTopologyScene(p)
  const { isDark } = useTheme()
  const {
    t,
    LAYOUTS,
    rootRef,
    stageRef,
    canvasRef,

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
    nodes,
    el,
    palette,
    shown,
  } = scene
  const { drawMap, placeOnMap, fitMap, applyZoomMode, openBaseMap, closeBaseMap, mapNote } =
    useTopologyMap(scene, setView, () => requestRender())
  const { requestRender, onTraffic, onBlock } = useTopologyDrawing(scene, drawMap)
  const { applyForces, rebuild } = createLayout(scene, placeOnMap, fitView, requestRender)
  // --- Масштаб и вписывание

  function setView(next: ZoomTransform): void {
    const canvas = el(canvasRef.value)
    if (canvas && scene.zoomBehavior) d3select(canvas).call(scene.zoomBehavior.transform, next)
  }

  function fitView(byUser: boolean): void {
    if (!scene.zoomBehavior || !scene.width || !scene.height) return
    if (byUser) scene.userMoved = false
    if (isMap.value) {
      fitMap()
      return
    }
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of nodes.values()) {
      if (n.x === undefined || n.y === undefined) continue
      minX = Math.min(minX, n.x - n.r)
      minY = Math.min(minY, n.y - n.r)
      maxX = Math.max(maxX, n.x + n.r)
      maxY = Math.max(maxY, n.y + n.r)
    }
    if (!Number.isFinite(minX)) return
    const pad = 24
    const k = Math.max(
      0.15,
      Math.min(
        2.2,
        Math.min(
          (scene.width - pad * 2) / (maxX - minX || 1),
          (scene.height - pad * 2) / (maxY - minY || 1)
        )
      )
    )
    setView(
      zoomIdentity
        .translate(
          scene.width / 2 - ((minX + maxX) / 2) * k,
          scene.height / 2 - ((minY + maxY) / 2) * k
        )
        .scale(k)
    )
  }

  function zoomBy(factor: number): void {
    scene.userMoved = true
    const canvas = el(canvasRef.value)
    if (canvas && scene.zoomBehavior) d3select(canvas).call(scene.zoomBehavior.scaleBy, factor)
  }

  function focusNode(id: string): void {
    const node = nodes.get(id)
    if (!node) return
    if (!shown(node)) toggleHidden(coloring.value.groupOf(node.spec.row!))
    scene.userMoved = true

    if (isMap.value) {
      const at = scene.geo.get(id)
      if (at) {
        const k = Math.max(scene.transform.k, 2 ** 6)
        setView(
          zoomIdentity
            .translate(scene.width / 2 - at.x * k - at.dx, scene.height / 2 - at.y * k - at.dy)
            .scale(k)
        )
      }
      select(id)
      return
    }
    const n = nodes.get(id)
    const canvas = el(canvasRef.value)
    if (!n || n.x === undefined || n.y === undefined || !canvas || !scene.zoomBehavior) return
    const k = Math.max(scene.transform.k, 1.6)
    d3select(canvas).call(
      scene.zoomBehavior.transform,
      zoomIdentity.translate(scene.width / 2 - n.x * k, scene.height / 2 - n.y * k).scale(k)
    )
    select(id)
  }
  // --- Щипок на тачпаде Mac: WebKit присылает жесты, а не колесо с Ctrl, как Chromium.

  let gestureScale = 1
  let gesturing = false

  function onGestureStart(event: Event): void {
    event.preventDefault()
    gesturing = true
    gestureScale = scene.transform.k
  }

  function onGestureChange(event: Event): void {
    event.preventDefault()
    const canvas = el(canvasRef.value)
    if (!canvas || !scene.zoomBehavior) return
    const g = event as Event & { scale?: number; clientX?: number; clientY?: number }
    const rect = canvas.getBoundingClientRect()
    const at: [number, number] =
      g.clientX !== undefined && g.clientY !== undefined
        ? [g.clientX - rect.left, g.clientY - rect.top]
        : [scene.width / 2, scene.height / 2]
    scene.userMoved = true
    d3select(canvas).call(scene.zoomBehavior.scaleTo, gestureScale * (g.scale ?? 1), at)
  }

  function onGestureEnd(event: Event): void {
    event.preventDefault()
    gesturing = false
  }

  const GESTURES: Array<[string, (event: Event) => void]> = [
    ['gesturestart', onGestureStart],
    ['gesturechange', onGestureChange],
    ['gestureend', onGestureEnd],
  ]

  // --- Указатель

  /** Ближайшая видимая нода под указателем. */
  function hitTest(clientX: number, clientY: number): string | null {
    const canvas = el(canvasRef.value)
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    const px = clientX - rect.left
    const py = clientY - rect.top
    let best: string | null = null
    if (isMap.value) {
      let bestD = 12 ** 2
      for (const [id, at] of scene.onScreen) {
        const d = (at.x - px) ** 2 + (at.y - py) ** 2
        if (d < bestD) {
          bestD = d
          best = id
        }
      }
      return best
    }
    const [x, y] = scene.transform.invert([px, py])
    let bestD = Math.max(10, 14 / scene.transform.k) ** 2
    for (const n of nodes.values()) {
      if (n.x === undefined || n.y === undefined || !shown(n)) continue
      const d = (n.x - x) ** 2 + (n.y - y) ** 2
      if (d < bestD) {
        bestD = d
        best = n.id
      }
    }
    return best
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return
    const id = hitTest(event.clientX, event.clientY)
    if (id !== hoverId.value) {
      hoverId.value = id
      requestRender()
    }
  }

  function onPointerLeave(): void {
    if (hoverId.value) {
      hoverId.value = null
      requestRender()
    }
  }

  function select(id: string | null): void {
    selectedId.value = id
    const spec = id ? nodes.get(id)?.spec : null
    emit('select', spec?.kind === 'node' ? id : null)
    requestRender()
  }

  let dragged = false
  function onClick(event: MouseEvent): void {
    if (dragged) {
      dragged = false
      return
    }
    const id = hitTest(event.clientX, event.clientY)
    select(id && id === selectedId.value ? null : id)
  }

  // --- Полный экран

  function toggleFullscreen(): void {
    const root = el(rootRef.value)
    if (!root) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (root.requestFullscreen)
      void root.requestFullscreen().catch(() => (isFullscreen.value = !isFullscreen.value))
    else isFullscreen.value = !isFullscreen.value
  }

  function onFullscreenChange(): void {
    isFullscreen.value = document.fullscreenElement === el(rootRef.value)
  }

  // --- Жизненный цикл

  let resizeObserver: ResizeObserver | null = null
  const stops: Array<() => void> = []

  function resize(): void {
    const stage = el(stageRef.value)
    const canvas = el(canvasRef.value)
    if (!stage || !canvas) return
    scene.width = stage.clientWidth
    scene.height = stage.clientHeight
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(scene.width * dpr)
    canvas.height = Math.round(scene.height * dpr)
    scene.baseMap?.resize()
    applyZoomMode()
    if (!scene.userMoved) fitView(false)
    requestRender()
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return
    if (selectedId.value) select(null)
    else if (!document.fullscreenElement) isFullscreen.value = false
  }

  onMounted(() => {
    const canvas = el(canvasRef.value)
    if (!canvas) return
    palette.value = readPalette(canvas)

    let ticks = 0
    scene.simulation = forceSimulation<SimNode, SimLink>([])
      .alphaDecay(0.025)
      .on('tick', () => {
        if (!scene.userMoved && ++ticks % 8 === 0) fitView(false)
        requestRender()
      })
      .on('end', () => {
        if (!scene.userMoved) fitView(false)
      })

    scene.zoomBehavior = d3zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.1, 8])
      // Колесо без Ctrl листает страницу, один палец — тоже: схема не ловит прокрутку.
      .filter((event: Event) => {
        if (event.type === 'wheel')
          return !gesturing && ((event as WheelEvent).ctrlKey || (event as WheelEvent).metaKey)
        if (event.type.startsWith('touch')) return (event as TouchEvent).touches.length > 1
        return !(event as MouseEvent).button
      })
      .on('start', () => {
        dragged = false
      })
      .on('zoom', (event: { transform: ZoomTransform; sourceEvent: Event | null }) => {
        scene.transform = event.transform
        if (event.sourceEvent) {
          scene.userMoved = true
          if (event.sourceEvent.type === 'mousemove' || event.sourceEvent.type === 'touchmove')
            dragged = true
        }
        requestRender()
      })
    d3select(canvas).call(scene.zoomBehavior).on('dblclick.zoom', null)
    for (const [type, handler] of GESTURES) canvas.addEventListener(type, handler)

    resizeObserver = new ResizeObserver(resize)
    const stage = el(stageRef.value)
    if (stage) resizeObserver.observe(stage)
    resize()
    rebuild()

    stops.push(onRpcTraffic(onTraffic), wsService.on('block', onBlock))
    document.addEventListener('fullscreenchange', onFullscreenChange)
    window.addEventListener('keydown', onKey)
  })

  onBeforeUnmount(() => {
    const canvas = el(canvasRef.value)
    for (const [type, handler] of GESTURES) canvas?.removeEventListener(type, handler)
    closeBaseMap()
    scene.simulation?.stop()
    scene.simulation = null
    resizeObserver?.disconnect()
    stops.forEach((stop) => stop())
    if (canvas) d3select(canvas).on('.zoom', null)
    document.removeEventListener('fullscreenchange', onFullscreenChange)
    window.removeEventListener('keydown', onKey)
  })

  watch(() => p.revision, rebuild)
  watch(layout, (next) => {
    scene.userMoved = false
    applyZoomMode()
    if (next === 'map') {
      scene.simulation?.stop()
      placeOnMap()
      fitView(false)
      emit('map')
      requestRender()
      void nextTick(openBaseMap)
      return
    }
    closeBaseMap()
    applyForces()
    fitView(false)
    if (scene.reducedMotion) {
      scene.simulation?.alpha(1).tick(240).stop()
      fitView(false)
      requestRender()
    } else scene.simulation?.alpha(0.9).restart()
  })
  watch(
    () => p.highlight,
    (matching) => {
      // При смене страны закрываем карточку узла, который исчез из таблицы.
      const id = selectedId.value
      if (matching && id && nodes.get(id)?.spec.kind === 'node' && !matching.has(id)) {
        select(null)
      } else {
        requestRender()
      }
    }
  )
  // Спрятали группу — выбранная в ней нода больше не выбрана, карта вписывается заново.
  watch([colorMode, hidden], () => {
    const chosen = selectedId.value ? nodes.get(selectedId.value) : undefined
    if (chosen && !shown(chosen)) select(null)
    if (isMap.value && !scene.userMoved) fitView(false)
    requestRender()
  })
  watch(isDark, (dark) => {
    const canvas = el(canvasRef.value)
    if (canvas) palette.value = readPalette(canvas)
    scene.baseMap?.setDark(dark)
    requestRender()
  })

  return {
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
  }
}
