import { watch, onBeforeUnmount } from 'vue'
import { currentProxy } from '@/helpers/api/node-selector'
import { nodeIp } from '@/services/network-map/network-snapshot'
import { ME_ID, proxyIdByHost } from '@/services/network-map/topology-model'
import { roundRect, type Palette } from './topology-palette'
import {
  FLASH_MS,
  LAYER_P2P,
  LAYER_REQUEST,
  LAYER_POOL,
  type Scene,
  type SimNode,
} from './topology-scene'
export function useTopologyDrawing(
  scene: Scene,
  drawMap: (ctx: CanvasRenderingContext2D, colors: Palette) => void
) {
  const {
    p,
    t,
    nodes,
    flashing,
    currentProxyHost,
    reducedMotion,
    hidden,
    isMap,
    blockEvent,
    canvasRef,
    el,
    palette,
    selectedId,
    hoverId,
    shown,
    coloring,
  } = scene
  let timer: number | undefined
  // --- Анимации: запросы приложения и новые блоки

  interface Pulse {
    path: SimNode[]
    start: number
    ok: boolean
  }
  const PULSE_MS = 900
  let pulses: Pulse[] = []
  let proxyIds = new Map<string, string>()
  watch(
    () => p.revision,
    () => {
      proxyIds = proxyIdByHost(p.snapshot.proxies)
    },
    { immediate: true }
  )

  function onTraffic(event: { proxy: string; node: string | null; ok: boolean }): void {
    currentProxyHost.value = currentProxy()?.host ?? event.proxy
    if (reducedMotion || hidden.value.has(LAYER_REQUEST)) return
    const target = event.node ? nodes.get(nodeIp(event.node, event.proxy)) : undefined
    if (isMap.value) {
      // Вас и прокси на карте нет — вспыхивает только нода, что ответила.
      if (target) {
        flashing.set(target.id, performance.now())
        requestRender()
      }
      return
    }
    const me = nodes.get(ME_ID)
    const proxy = nodes.get(proxyIds.get(event.proxy) ?? '')
    if (!me || !proxy) return
    const path = [me, proxy]
    if (target) path.push(target)
    pulses.push({ path, start: performance.now(), ok: event.ok })
    if (pulses.length > 40) pulses = pulses.slice(-40)
    requestRender()
  }

  function onBlock(data: { height?: unknown }): void {
    const h = typeof data?.height === 'number' ? data.height : Number(data?.height)
    if (!Number.isFinite(h) || h <= 0) return
    blockEvent.value = { height: h, at: Date.now() }
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      if (blockEvent.value && Date.now() - blockEvent.value.at >= 4000) blockEvent.value = null
    }, 4100)
    if (reducedMotion) return
    scene.flashAt = performance.now()
    requestRender()
  }

  // --- Рисование

  let frame = 0
  function requestRender(): void {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      draw()
    })
  }

  function draw(): void {
    const canvas = el(canvasRef.value)
    const ctx = canvas?.getContext('2d')
    const colors = palette.value
    if (!canvas || !ctx || !colors) return
    if (isMap.value) {
      drawMap(ctx, colors)
      return
    }
    const dpr = window.devicePixelRatio || 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, scene.width, scene.height)
    ctx.translate(scene.transform.x, scene.transform.y)
    ctx.scale(scene.transform.k, scene.transform.k)
    const k = scene.transform.k
    const now = performance.now()

    const focus = selectedId.value ?? hoverId.value
    const near = focus ? (scene.neighbors.get(focus) ?? new Set<string>()) : null
    const dim = (id: string): boolean => {
      if (near) return id !== focus && !near.has(id) && id !== ME_ID
      if (p.highlight) return !p.highlight.has(id) && nodes.get(id)?.kind === 'node'
      return false
    }

    const showP2p = !hidden.value.has(LAYER_P2P)
    const showPool = !hidden.value.has(LAYER_POOL)

    // Связи между нодами.
    ctx.lineWidth = 0.7 / k
    for (const l of scene.links) {
      if (l.kind !== 'p2p' || !showP2p || !shown(l.source) || !shown(l.target)) continue
      const active = focus && (l.source.id === focus || l.target.id === focus)
      ctx.globalAlpha = active ? 0.9 : near || p.highlight ? 0.05 : 0.16
      ctx.strokeStyle = active ? colors.primary : colors.border
      ctx.beginPath()
      ctx.moveTo(l.source.x!, l.source.y!)
      ctx.lineTo(l.target.x!, l.target.y!)
      ctx.stroke()
    }
    // Пулы прокси и ваши подключения к прокси.
    ctx.setLineDash([4 / k, 3 / k])
    for (const l of scene.links) {
      if (l.kind === 'p2p' || (l.kind === 'pool' && (!showPool || !shown(l.target)))) continue
      const deadProxy = l.kind === 'access' && !l.target.spec.proxies?.some((x) => x.ok)
      const active = focus && (l.source.id === focus || l.target.id === focus)
      ctx.globalAlpha =
        l.kind === 'access' ? (deadProxy ? 0.35 : 0.8) : active ? 0.9 : near ? 0.08 : 0.35
      ctx.strokeStyle = deadProxy ? colors.textDimmed : colors.primary
      ctx.lineWidth = (l.kind === 'access' ? 1.4 : 0.8) / k
      ctx.beginPath()
      ctx.moveTo(l.source.x!, l.source.y!)
      ctx.lineTo(l.target.x!, l.target.y!)
      ctx.stroke()
    }
    ctx.setLineDash([])

    const flashLeft = scene.flashAt ? 1 - (now - scene.flashAt) / FLASH_MS : 0
    const colorOf = coloring.value.colorOf

    // Ноды.
    for (const n of nodes.values()) {
      if (n.kind !== 'node' || n.x === undefined || !shown(n)) continue
      const row = n.spec.row!
      ctx.globalAlpha = dim(n.id) ? 0.15 : 1
      if (flashLeft > 0 && row.sync === 'synced' && !dim(n.id)) {
        ctx.fillStyle = colors.success
        ctx.globalAlpha = 0.35 * flashLeft
        ctx.beginPath()
        ctx.arc(n.x, n.y!, n.r + 2 + (1 - flashLeft) * 8, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      }
      const lit = flashing.get(n.id)
      if (lit && now - lit < 700) {
        ctx.fillStyle = colors.primary
        ctx.globalAlpha = 0.5 * (1 - (now - lit) / 700)
        ctx.beginPath()
        ctx.arc(n.x, n.y!, n.r + 5, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = dim(n.id) ? 0.15 : 1
      }
      ctx.fillStyle = colorOf(row)
      ctx.beginPath()
      ctx.arc(n.x, n.y!, n.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.lineWidth = 1 / k
      ctx.strokeStyle = row.proxies.length ? colors.primary : colors.bg
      ctx.stroke()
      if (n.id === focus) {
        ctx.lineWidth = 2 / k
        ctx.strokeStyle = colors.text
        ctx.beginPath()
        ctx.arc(n.x, n.y!, n.r + 3 / k, 0, Math.PI * 2)
        ctx.stroke()
      }
    }
    ctx.globalAlpha = 1

    // Прокси — квадраты с номером.
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const n of nodes.values()) {
      if (n.kind !== 'proxy' || n.x === undefined) continue
      const ok = n.spec.proxies?.some((x) => x.ok)
      const current = n.spec.proxies?.some((x) => x.host === currentProxyHost.value)
      const s = n.r
      ctx.fillStyle = ok ? colors.primary : colors.textDimmed
      roundRect(ctx, n.x - s, n.y! - s, s * 2, s * 2, 3)
      ctx.fill()
      if (current || n.id === focus) {
        ctx.lineWidth = 2 / k
        ctx.strokeStyle = colors.text
        roundRect(ctx, n.x - s - 3 / k, n.y! - s - 3 / k, (s + 3 / k) * 2, (s + 3 / k) * 2, 4)
        ctx.stroke()
      }
      ctx.fillStyle = colors.bg
      ctx.font = `600 ${n.spec.label.length > 2 ? 7 : 9}px ${colors.font}`
      ctx.fillText(n.spec.label.replace(/ · /g, '·'), n.x, n.y! + 0.5)
    }

    // Вы.
    const me = nodes.get(ME_ID)
    if (me?.x !== undefined) {
      ctx.fillStyle = colors.text
      ctx.beginPath()
      ctx.arc(me.x, me.y!, me.r, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = colors.bg
      ctx.font = `600 8px ${colors.font}`
      ctx.fillText(t('explorerNetwork.me'), me.x, me.y! + 0.5)
    }

    // Подписи: у выбранной ноды и её соседей; при крупном масштабе — у всех открытых.
    ctx.font = `${10 / Math.max(k, 1)}px ${colors.font}`
    ctx.textAlign = 'left'
    ctx.fillStyle = colors.text
    for (const n of nodes.values()) {
      if (n.kind !== 'node' || n.x === undefined || !shown(n)) continue
      const show = n.id === focus || (k >= 2.4 && n.tier === 2 && !dim(n.id))
      if (show) ctx.fillText(n.spec.label, n.x + n.r + 3 / k, n.y!)
    }

    // Запросы приложения: точка бежит «вы → прокси → нода».
    let animating = flashLeft > 0
    pulses = pulses.filter((pulse) => now - pulse.start < PULSE_MS)
    for (const pulse of pulses) {
      animating = true
      const progress = (now - pulse.start) / PULSE_MS
      const segments = pulse.path.length - 1
      const at = Math.min(segments - 1e-6, progress * segments)
      const i = Math.floor(at)
      const a = pulse.path[i]!
      const b = pulse.path[i + 1]!
      const f = at - i
      const x = a.x! + (b.x! - a.x!) * f
      const y = a.y! + (b.y! - a.y!) * f
      ctx.fillStyle = pulse.ok ? colors.primary : colors.error
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(x, y, 3 / Math.sqrt(k), 0, Math.PI * 2)
      ctx.fill()
      if (progress > 0.95 && pulse.ok) flashing.set(pulse.path[pulse.path.length - 1]!.id, now)
    }
    for (const [id, at] of flashing) {
      if (now - at < 700) animating = true
      else flashing.delete(id)
    }
    ctx.globalAlpha = 1
    if (animating) requestRender()
  }

  onBeforeUnmount(() => {
    window.clearTimeout(timer)
    if (frame) cancelAnimationFrame(frame)
  })
  return { requestRender, onBlock, onTraffic }
}
