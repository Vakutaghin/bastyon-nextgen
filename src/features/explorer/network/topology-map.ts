import { computed, ref } from 'vue'
import { zoomIdentity, type ZoomTransform } from 'd3'
import { useI18n } from 'vue-i18n'
import { useTheme } from '@/composables/use-theme'
import { bcp47 } from '@/i18n'
import { useTorMedia } from '@/composables/use-tor-media'
import { formatExplorerNumber } from '../format-explorer'
import { landPoints, MAP_MAX_ZOOM, mercator, spreadOffset, WORLD, type Canvas2D } from './geo-map'
import type { Palette } from './topology-palette'
import { FLASH_MS, LAYER_P2P, type Scene, type SimNode } from './topology-scene'
export function useTopologyMap(
  scene: Scene,
  setView: (z: ZoomTransform) => void,
  requestRender: () => void
) {
  const { p, t, nodes, flashing, isMap, baseMapRef, shown, selectedId, hoverId, hidden, coloring } =
    scene
  const { locale } = useI18n()
  const { isDark } = useTheme()
  const { mediaBlocked } = useTorMedia()
  const unplaced = ref(0)
  /** Шаг подсолнуха нод одного города, px. */
  const MAP_GAP = 8
  const TOPO_SCALE: [number, number] = [0.1, 8]
  const NO_LIMIT: [[number, number], [number, number]] = [
    [-Infinity, -Infinity],
    [Infinity, Infinity],
  ]

  function placeOnMap(): void {
    const cities = new Map<string, { at: { x: number; y: number }; list: SimNode[] }>()
    let missing = 0
    for (const n of nodes.values()) {
      if (n.kind !== 'node') continue
      const place = p.locate(n.spec.row!)
      if (!place) {
        missing++
        continue
      }
      const key = `${place.lat.toFixed(2)},${place.lon.toFixed(2)}`
      let city = cities.get(key)
      if (!city) {
        city = { at: mercator(place.lat, place.lon), list: [] }
        cities.set(key, city)
      }
      city.list.push(n)
    }
    scene.geo = new Map()
    for (const { at, list } of cities.values()) {
      // В середине — самая связанная; порядок стабилен между перерисовками.
      list.sort(
        (a, b) => (b.spec.row?.degree ?? 0) - (a.spec.row?.degree ?? 0) || a.id.localeCompare(b.id)
      )
      list.forEach((n, i) => scene.geo.set(n.id, { ...at, ...spreadOffset(i, MAP_GAP) }))
    }
    unplaced.value = missing
  }

  const mapNote = computed(() => {
    if (p.citiesStatus === 'loading') return t('explorerNetwork.mapCitiesLoading')
    if (p.citiesStatus === 'failed') return t('explorerNetwork.mapCitiesFailed')
    return unplaced.value
      ? t('explorerNetwork.mapUnplaced', { n: formatExplorerNumber(unplaced.value) })
      : ''
  })

  const baseReady = ref(false)
  let baseOpening = false

  /** Подложка — отдельным чанком MapLibre; без WebGL остаётся фон из точек суши. */
  async function openBaseMap(): Promise<void> {
    if (scene.baseMap || baseOpening) return
    baseOpening = true
    try {
      const { createBaseMap } = await import('./base-map')
      const container = baseMapRef.value
      if (!isMap.value || !container || scene.baseMap) return
      scene.baseMap = createBaseMap(container, {
        dark: isDark.value,
        language: bcp47(locale.value),
        viaTor: mediaBlocked.value,
        onReady: () => {
          baseReady.value = true
          requestRender()
        },
        onError: () => console.warn('[network-map] base map style failed to load'),
      })
      scene.baseMap.setView(scene.transform, scene.width, scene.height)
    } catch (error) {
      console.warn('[network-map] base map unavailable:', error)
    } finally {
      baseOpening = false
    }
  }

  function closeBaseMap(): void {
    scene.baseMap?.destroy()
    scene.baseMap = null
    baseReady.value = false
  }

  /** Фон, пока подложки нет: суша точками, как на карте стран. */
  function drawLand(ctx: Canvas2D, colors: Palette): void {
    ctx.fillStyle = colors.bg
    ctx.fillRect(0, 0, scene.width, scene.height)
    const k = scene.transform.k
    const r = Math.max(0.6, Math.min(3, k * 0.4))
    ctx.fillStyle = colors.border
    ctx.beginPath()
    for (const pt of landPoints()) {
      const x = scene.transform.x + pt.x * k
      const y = scene.transform.y + pt.y * k
      if (x < -r || y < -r || x > scene.width + r || y > scene.height + r) continue
      ctx.moveTo(x + r, y)
      ctx.arc(x, y, r, 0, Math.PI * 2)
    }
    ctx.fill()
  }

  /** Мельче мира карту не уменьшаем: по высоте он заполняет окно — за полюсами пусто. */
  function mapMinScale(): number {
    return Math.max(0.5, scene.height / WORLD)
  }

  function applyZoomMode(): void {
    if (!scene.zoomBehavior) return
    if (isMap.value) {
      scene.zoomBehavior.scaleExtent([mapMinScale(), 2 ** MAP_MAX_ZOOM]).translateExtent([
        [-WORLD, 0],
        [WORLD * 2, WORLD],
      ])
    } else {
      scene.zoomBehavior.scaleExtent(TOPO_SCALE).translateExtent(NO_LIMIT)
    }
  }

  function fitMap(): void {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const [id, at] of scene.geo) {
      const n = nodes.get(id)
      if (!n || !shown(n)) continue
      minX = Math.min(minX, at.x)
      minY = Math.min(minY, at.y)
      maxX = Math.max(maxX, at.x)
      maxY = Math.max(maxY, at.y)
    }
    const min = mapMinScale()
    const pad = 48
    const any = Number.isFinite(minX)
    // Одна страна не раздувается до улицы: глубже 6-го уровня вписывание не идёт.
    const k = any
      ? Math.max(
          min,
          Math.min(
            2 ** 6,
            (scene.width - pad * 2) / (maxX - minX || 1e-3),
            (scene.height - pad * 2) / (maxY - minY || 1e-3)
          )
        )
      : min
    const cx = any ? (minX + maxX) / 2 : WORLD / 2
    const cy = any ? (minY + maxY) / 2 : WORLD / 2
    setView(zoomIdentity.translate(scene.width / 2 - cx * k, scene.height / 2 - cy * k).scale(k))
  }

  function drawMap(ctx: Canvas2D, colors: Palette): void {
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, scene.width, scene.height)
    if (!baseReady.value) drawLand(ctx, colors)
    scene.baseMap?.setView(scene.transform, scene.width, scene.height)
    const now = performance.now()

    scene.onScreen = new Map()
    for (const [id, at] of scene.geo) {
      const n = nodes.get(id)
      if (!n || !shown(n)) continue
      scene.onScreen.set(id, {
        x: scene.transform.x + at.x * scene.transform.k + at.dx,
        y: scene.transform.y + at.y * scene.transform.k + at.dy,
      })
    }

    const focus = selectedId.value ?? hoverId.value
    const near = focus ? (scene.neighbors.get(focus) ?? new Set<string>()) : null
    const dim = (id: string): boolean => {
      if (near) return id !== focus && !near.has(id)
      if (p.highlight) return !p.highlight.has(id)
      return false
    }

    if (!hidden.value.has(LAYER_P2P)) {
      ctx.lineWidth = 0.8
      for (const l of scene.links) {
        if (l.kind !== 'p2p') continue
        const a = scene.onScreen.get(l.source.id)
        const b = scene.onScreen.get(l.target.id)
        if (!a || !b) continue
        const active = focus && (l.source.id === focus || l.target.id === focus)
        ctx.globalAlpha = active ? 0.9 : near || p.highlight ? 0.04 : 0.14
        ctx.strokeStyle = active ? colors.primary : colors.textMuted
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
    }

    const flashLeft = scene.flashAt ? 1 - (now - scene.flashAt) / FLASH_MS : 0
    const colorOf = coloring.value.colorOf
    let animating = flashLeft > 0
    for (const [id, at] of scene.onScreen) {
      if (at.x < -20 || at.y < -20 || at.x > scene.width + 20 || at.y > scene.height + 20) continue
      const n = nodes.get(id)!
      const row = n.spec.row!
      const r = n.r + 1
      const faded = dim(id)
      if (flashLeft > 0 && row.sync === 'synced' && !faded) {
        ctx.fillStyle = colors.success
        ctx.globalAlpha = 0.35 * flashLeft
        ctx.beginPath()
        ctx.arc(at.x, at.y, r + 2 + (1 - flashLeft) * 8, 0, Math.PI * 2)
        ctx.fill()
      }
      const lit = flashing.get(id)
      if (lit !== undefined && now - lit < 700) {
        animating = true
        ctx.fillStyle = colors.primary
        ctx.globalAlpha = 0.5 * (1 - (now - lit) / 700)
        ctx.beginPath()
        ctx.arc(at.x, at.y, r + 6, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = faded ? 0.2 : 1
      ctx.fillStyle = colorOf(row)
      ctx.beginPath()
      ctx.arc(at.x, at.y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.lineWidth = 1.2
      ctx.strokeStyle = row.proxies.length ? colors.primary : colors.bg
      ctx.stroke()
      if (id === focus) {
        ctx.lineWidth = 2
        ctx.strokeStyle = colors.text
        ctx.beginPath()
        ctx.arc(at.x, at.y, r + 3, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1

    // Подпись выбранной ноды — с обводкой цветом фона, чтобы читалась поверх карты.
    const label = focus ? scene.onScreen.get(focus) : undefined
    const spec = focus ? nodes.get(focus)?.spec : undefined
    if (label && spec) {
      ctx.font = `600 11px ${colors.font}`
      // У правого края карты — слева от точки.
      const toLeft = label.x + 9 + ctx.measureText(spec.label).width > scene.width
      const x = label.x + (toLeft ? -9 : 9)
      ctx.textAlign = toLeft ? 'right' : 'left'
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 3
      ctx.strokeStyle = colors.bg
      ctx.strokeText(spec.label, x, label.y)
      ctx.fillStyle = colors.text
      ctx.fillText(spec.label, x, label.y)
    }

    for (const [id, at] of flashing) if (now - at >= 700) flashing.delete(id)
    if (animating) requestRender()
  }

  return { placeOnMap, fitMap, applyZoomMode, drawMap, openBaseMap, closeBaseMap, mapNote }
}
