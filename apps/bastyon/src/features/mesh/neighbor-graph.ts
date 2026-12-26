/** Local directed network graph. Detailed measurements remain in the list below. */
export function neighborGraph(
  center: number,
  edges: ReadonlyArray<{ from: number; to: number; snr: number | null }>
) {
  const around = new Map<number, { incoming: boolean; outgoing: boolean }>()
  for (const e of edges) {
    const incoming = e.to === center
    if (!incoming && e.from !== center) continue
    const id = incoming ? e.from : e.to
    if (!id || id === center) continue
    const flags = around.get(id) ?? { incoming: false, outgoing: false }
    if (incoming) flags.incoming = true
    else flags.outgoing = true
    around.set(id, flags)
  }
  const list = [...around.entries()].sort(([a], [b]) => a - b).slice(0, 10)
  return list.map(([id, flags], index) => {
    const angle = (index * Math.PI * 2) / list.length
    const x = Math.cos(angle),
      y = Math.sin(angle)
    return { id, ...flags, x1: x * 19, y1: y * 19, x2: x * 91, y2: y * 91, x: x * 106, y: y * 106 }
  })
}
