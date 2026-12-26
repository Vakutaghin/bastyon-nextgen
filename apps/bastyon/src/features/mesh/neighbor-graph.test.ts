import { expect, it } from 'vitest'
import { neighborGraph } from './neighbor-graph'

it('combines reciprocal signals, keeps one-way arrows and a stable layout', () => {
  const edges = [
    { from: 3, to: 1, snr: -2 },
    { from: 2, to: 1, snr: 0 },
    { from: 1, to: 3, snr: 5 },
    { from: 9, to: 2, snr: 2 },
  ]
  const graph = neighborGraph(1, edges)
  expect(graph).toMatchObject([
    { id: 2, incoming: true, outgoing: false },
    { id: 3, incoming: true, outgoing: true },
  ])
  expect(neighborGraph(1, edges.reverse())).toEqual(graph)
})
