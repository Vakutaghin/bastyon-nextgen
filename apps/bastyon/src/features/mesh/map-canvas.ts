import { select, zoom, zoomIdentity, type ZoomTransform } from 'd3'
import { mercator, landPoints, WORLD } from '@/features/explorer/network/geo-map'
import { decodeTile } from '@/mesh/map/install'
import type { Region } from '@/mesh/map/archive'
import type { Point } from './map-points'

export function mapCanvas(canvas: HTMLCanvasElement, onPick: (id: string) => void) {
  const ctx = canvas.getContext('2d')!
  const element = select(canvas)
  let view = zoomIdentity
  let points: Point[] = []
  let picked = ''
  let region: Region | undefined
  let frame = 0,
    closed = false
  let width = 0,
    height = 0
  const cache = new Map<string, ImageBitmap | null>()
  const controls = zoom<HTMLCanvasElement, unknown>()
    .scaleExtent([0.5, 2 ** 20])
    .on('zoom', (e: { transform: ZoomTransform }) => {
      view = e.transform
      refresh()
    })
  element.call(controls)
  function refresh() {
    if (!frame && !closed) frame = requestAnimationFrame(draw)
  }
  function center(latitude: number, longitude: number, k: number) {
    const p = mercator(latitude, longitude)
    element.call(
      controls.transform,
      zoomIdentity.translate(width / 2 - p.x * k, height / 2 - p.y * k).scale(k)
    )
  }
  function overview() {
    const h = region?.header
    if (h)
      center(h.centerLat, h.centerLon, 2 ** Math.max(h.minZoom, Math.min(h.centerZoom, h.maxZoom)))
    else center(0, 0, Math.min(width, height) / WORLD)
  }
  function resize() {
    const init = !width
    const dx = (canvas.clientWidth - width) / 2,
      dy = (canvas.clientHeight - height) / 2
    width = canvas.clientWidth
    height = canvas.clientHeight
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = width * ratio
    canvas.height = height * ratio
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    controls.translateExtent([
      [-width, -height],
      [WORLD + width, WORLD + height],
    ])
    if (init) overview()
    else element.call(controls.translateBy, dx / view.k, dy / view.k)
  }
  function clear() {
    for (const tile of cache.values()) tile?.close()
    cache.clear()
  }
  function background(source: Region) {
    const h = source.header
    const z = Math.min(h.maxZoom, Math.max(0, Math.floor(Math.log2(view.k))))
    if (z < h.minZoom) return
    const scale = (WORLD * view.k) / 2 ** z
    for (
      let x = Math.max(0, Math.floor(-view.x / scale));
      x < Math.min(2 ** z, (width - view.x) / scale);
      x++
    ) {
      for (
        let y = Math.max(0, Math.floor(-view.y / scale));
        y < Math.min(2 ** z, (height - view.y) / scale);
        y++
      ) {
        const key = [z, x, y].join('/')
        const image = cache.get(key)
        if (image)
          ctx.drawImage(image, view.x + x * scale, view.y + y * scale, scale + 0.5, scale + 0.5)
        if (image !== undefined) continue
        if (cache.size >= 64) {
          const old = cache.keys().next().value!
          cache.get(old)?.close()
          cache.delete(old)
        }
        cache.set(key, null)
        const tile = source.tile(z, x, y)
        if (tile)
          void decodeTile(tile)
            .then((bitmap) => {
              if (closed || source !== region || !cache.has(key)) {
                bitmap.close()
                return
              }
              cache.set(key, bitmap)
              refresh()
            })
            .catch(() => {})
      }
    }
  }
  const screen = (p: Point) => {
    const { x, y } = mercator(p.latitude, p.longitude)
    return { x: view.applyX(x), y: view.applyY(y) }
  }
  function draw() {
    frame = 0
    const style = getComputedStyle(canvas)
    const color = (name: string) => style.getPropertyValue('--ui-' + name)
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = color('text-muted')
    ctx.globalAlpha = 0.35
    for (const p of landPoints()) ctx.fillRect(view.applyX(p.x), view.applyY(p.y), 2, 2)
    ctx.globalAlpha = 1
    if (region) background(region)
    ctx.strokeStyle = color('text-muted')
    ctx.globalAlpha = 0.3
    const step = 30 / 2 ** Math.floor(Math.log2(view.k))
    const start = Math.max(-180, Math.floor(((view.invertX(0) * 360) / WORLD - 180) / step) * step)
    ctx.beginPath()
    for (let lon = start; lon <= 180; lon += step) {
      const x = view.applyX(mercator(0, lon).x)
      if (x > width) break
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
    }
    const top =
      (Math.atan(Math.sinh(Math.PI * (1 - (2 * view.invertY(0)) / WORLD))) * 180) / Math.PI
    for (let lat = Math.floor(Math.min(85, top) / step) * step; lat >= -85; lat -= step) {
      const y = view.applyY(mercator(lat, 0).y)
      if (y > height) break
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
    }
    ctx.stroke()
    ctx.globalAlpha = 1
    function pin(p: Point) {
      const { x, y } = screen(p)
      if (x < -14 || y < -14 || x > width + 14 || y > height + 14) return
      const r = p.id === picked ? 12 : 8
      ctx.fillStyle = color('primary')
      ctx.strokeStyle = color('bg-control')
      ctx.lineWidth = 2
      ctx.beginPath()
      if (p.network === 'meshtastic') ctx.arc(x, y, r, 0, Math.PI * 2)
      else if (p.network === 'meshcore') ctx.rect(x - r, y - r, 2 * r, 2 * r)
      else {
        ctx.moveTo(x, y - r)
        ctx.lineTo(x + r, y + r)
        ctx.lineTo(x - r, y + r)
        ctx.closePath()
      }
      ctx.fill()
      ctx.stroke()
      if (p.id === picked) {
        ctx.font = 'bold 14px system-ui'
        const length = Math.min(width - 20, ctx.measureText(p.name).width)
        const left = Math.max(10, Math.min(width - length - 10, x - length / 2))
        const baseline = y > 45 ? y - 22 : y + 32
        ctx.fillStyle = color('bg-control')
        ctx.fillRect(left - 5, baseline - 16, length + 10, 22)
        ctx.fillStyle = color('text')
        ctx.fillText(p.name, left, baseline, width - 20)
      }
    }
    points.forEach((p) => {
      if (p.id !== picked) pin(p)
    })
    const active = points.find((p) => p.id === picked)
    if (active) pin(active)
  }
  element.on('click.pin', (e: MouseEvent) => {
    let best = 22,
      id = ''
    for (const p of points) {
      const { x, y } = screen(p)
      const d = Math.hypot(e.offsetX - x, e.offsetY - y)
      if (d < best) {
        best = d
        id = p.id
      }
    }
    if (id) onPick(id)
  })
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  return {
    overview,
    zoomBy: (k: number) => element.call(controls.scaleBy, k),
    focus(p: Point) {
      center(
        p.latitude,
        p.longitude,
        Math.max(view.k, 2 ** Math.max(5, region?.header.minZoom ?? 0))
      )
    },
    update(next: Point[], id: string, source?: Region) {
      points = next
      picked = id
      if (region !== source) {
        clear()
        region = source
        overview()
      }
      refresh()
    },
    destroy() {
      closed = true
      observer.disconnect()
      element.on('.zoom', null).on('.pin', null)
      cancelAnimationFrame(frame)
      clear()
    },
  }
}
