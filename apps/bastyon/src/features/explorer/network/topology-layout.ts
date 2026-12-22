import { forceX, forceY, forceCollide, forceManyBody, forceRadial, forceLink } from 'd3'
import {
  buildTopology,
  type TopoTier,
  type TopoNodeSpec,
} from '@/services/network-map/topology-model'
import type { Scene, SimNode, SimLink } from './topology-scene'
export function createLayout(
  scene: Scene,
  placeOnMap: () => void,
  fitView: (byUser: boolean) => void,
  requestRender: () => void
) {
  const { p, nodes, layout, selectedId, hoverId, isMap, reducedMotion } = scene
  // --- Раскладка

  function ringRadii(): Record<TopoTier, number> {
    let open = 0
    let nat = 0
    for (const n of nodes.values()) {
      if (n.tier === 2) open++
      else if (n.tier === 3) nat++
    }
    const r1 = 70
    const r2 = r1 + 60 + Math.sqrt(open) * 9
    const r3 = r2 + 70 + Math.sqrt(nat) * 6
    return { 0: 0, 1: r1, 2: r2, 3: r3 }
  }

  function radiusOf(spec: TopoNodeSpec): number {
    if (spec.kind === 'me') return 11
    if (spec.kind === 'proxy') return 9
    const degree = spec.row?.degree ?? 0
    return 2.5 + Math.min(4, Math.sqrt(degree) * 0.45)
  }

  /** Угол по адресу — стабильный между перерисовками, для нод без соседей на кольце. */
  function hashAngle(id: string): number {
    let h = 0
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
    return (((h >>> 0) % 3600) / 3600) * Math.PI * 2
  }

  /**
   * Куда ставить узлы в раскладке «Кольца». Прокси и открытые ноды — поровну по
   * своим кольцам (открытые — группами по странам), нода за роутером — напротив
   * своих соседей с открытого кольца. Порядок, а не углы, раздаёт места, поэтому
   * кольцо заполнено ровно и ноды не налезают друг на друга.
   */
  function ringTargets(radii: Record<TopoTier, number>): Map<string, { x: number; y: number }> {
    const targets = new Map<string, { x: number; y: number }>()
    const place = (list: SimNode[], r: number, wobble = 0) => {
      list.forEach((n, i) => {
        const angle = -Math.PI / 2 + (i / Math.max(1, list.length)) * Math.PI * 2
        const radius = r + (wobble && i % 2 ? wobble : 0)
        targets.set(n.id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius })
      })
    }
    const byTier = (tier: TopoTier) => [...nodes.values()].filter((n) => n.tier === tier)

    place(byTier(1), radii[1])

    const open = byTier(2).sort((a, b) => {
      const ca = a.spec.row?.country ?? '~'
      const cb = b.spec.row?.country ?? '~'
      return ca.localeCompare(cb) || (b.spec.row?.degree ?? 0) - (a.spec.row?.degree ?? 0)
    })
    place(open, radii[2])
    const angleOf = new Map<string, number>()
    for (const n of open) {
      const t = targets.get(n.id)!
      angleOf.set(n.id, Math.atan2(t.y, t.x))
    }

    const behind = byTier(3)
      .map((n) => {
        let sx = 0
        let sy = 0
        for (const id of scene.neighbors.get(n.id) ?? []) {
          const angle = angleOf.get(id)
          if (angle === undefined) continue
          sx += Math.cos(angle)
          sy += Math.sin(angle)
        }
        return { n, angle: sx || sy ? Math.atan2(sy, sx) : hashAngle(n.id) }
      })
      // От верхней точки по часовой — как и открытое кольцо.
      .sort(
        (a, b) =>
          ((a.angle + Math.PI * 2.5) % (Math.PI * 2)) - ((b.angle + Math.PI * 2.5) % (Math.PI * 2))
      )
      .map((x) => x.n)
    place(behind, radii[3], 12)
    return targets
  }

  let targets = new Map<string, { x: number; y: number }>()

  function applyForces(): void {
    if (!scene.simulation) return
    const radii = ringRadii()
    if (layout.value === 'rings') {
      targets = ringTargets(radii)
      const toward = (axis: 'x' | 'y') => (d: SimNode) => targets.get(d.id)?.[axis] ?? 0
      scene.simulation
        .force('link', null)
        .force('charge', null)
        .force('radial', null)
        .force('x', forceX<SimNode>(toward('x')).strength(0.18))
        .force('y', forceY<SimNode>(toward('y')).strength(0.18))
        .force(
          'collide',
          forceCollide<SimNode>((d) => d.r + 1)
        )
      return
    }
    scene.simulation
      .force(
        'link',
        forceLink<SimNode, SimLink>(scene.links)
          .id((d) => d.id)
          .distance((l) => (l.kind === 'access' ? radii[1] : l.kind === 'pool' ? 70 : 34))
          .strength((l) => (l.kind === 'access' ? 0.5 : l.kind === 'pool' ? 0.05 : 0.07))
      )
      .force(
        'charge',
        forceManyBody<SimNode>()
          .strength((d) => (d.kind === 'node' ? -28 : -160))
          .distanceMax(300)
      )
      .force(
        'radial',
        forceRadial<SimNode>((d) => radii[d.tier], 0, 0).strength((d) =>
          d.kind === 'node' ? 0 : 0.3
        )
      )
      .force('x', forceX<SimNode>(0).strength(0.03))
      .force('y', forceY<SimNode>(0).strength(0.03))
      .force(
        'collide',
        forceCollide<SimNode>((d) => d.r + 1.5)
      )
  }

  /** Новая нода выходит из центра к своему месту или рядом с соседом — сеть «прорастает». */
  function spawnPoint(
    spec: TopoNodeSpec,
    radii: Record<TopoTier, number>
  ): { x: number; y: number } {
    if (layout.value === 'free') {
      for (const id of scene.neighbors.get(spec.id) ?? []) {
        const n = nodes.get(id)
        if (n?.x !== undefined && n.y !== undefined) {
          return { x: n.x + (Math.random() - 0.5) * 20, y: n.y + (Math.random() - 0.5) * 20 }
        }
      }
    }
    const angle = hashAngle(spec.id)
    const r = radii[spec.tier] * 0.5
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r }
  }

  function rebuild(): void {
    const model = buildTopology(p.snapshot, p.rows)
    scene.neighbors = new Map()
    for (const l of model.links) {
      if (!scene.neighbors.has(l.source)) scene.neighbors.set(l.source, new Set())
      if (!scene.neighbors.has(l.target)) scene.neighbors.set(l.target, new Set())
      scene.neighbors.get(l.source)!.add(l.target)
      scene.neighbors.get(l.target)!.add(l.source)
    }
    const keep = new Set(model.nodes.map((n) => n.id))
    for (const id of nodes.keys()) if (!keep.has(id)) nodes.delete(id)
    const radii = ringRadii()
    for (const spec of model.nodes) {
      const existing = nodes.get(spec.id)
      if (existing) {
        existing.spec = spec
        existing.tier = spec.tier
        existing.r = radiusOf(spec)
        continue
      }
      const at = spec.kind === 'me' ? { x: 0, y: 0 } : spawnPoint(spec, radii)
      nodes.set(spec.id, {
        id: spec.id,
        kind: spec.kind,
        tier: spec.tier,
        r: radiusOf(spec),
        spec,
        ...at,
        ...(spec.kind === 'me' ? { fx: 0, fy: 0 } : {}),
      })
    }
    scene.links = model.links
      .map((l) => {
        const source = nodes.get(l.source)
        const target = nodes.get(l.target)
        return source && target ? { key: l.key, kind: l.kind, source, target } : null
      })
      .filter((l): l is SimLink => l !== null)
    if (selectedId.value && !nodes.has(selectedId.value)) selectedId.value = null
    if (hoverId.value && !nodes.has(hoverId.value)) hoverId.value = null

    if (!scene.simulation) return
    scene.simulation.nodes([...nodes.values()])
    applyForces()
    if (isMap.value) {
      // На карте схема не раскладывается: места нод — города.
      placeOnMap()
      if (!scene.userMoved) fitView(false)
      requestRender()
      return
    }
    if (reducedMotion) {
      scene.simulation.alpha(1).tick(240).stop()
      fitView(false)
      requestRender()
    } else {
      scene.simulation.alpha(Math.max(scene.simulation.alpha(), 0.5)).restart()
    }
  }

  return { applyForces, rebuild }
}
