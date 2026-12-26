import { h, SELF, BOB, trackIncoming } from '@/mesh/store/reticulum-fixture'
import { it, expect } from 'vitest'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { useMeshChatStore } from '@/mesh/store/mesh-chat-store'
import { mapData, geoMessage } from './map-points'
import { mergeLocations } from '@/mesh/reticulum/locations'
const sample = { source: null, latitudeE6: 0, longitudeE6: 0, accuracyCm: 0, time: 1000 }
const other = 'bc'.repeat(16)
it('preserves zeroes, rejects invalid dates, invalid coordinates and replays, separates relays', () => {
  const result = mergeLocations(
    [],
    BOB,
    SELF,
    [
      sample,
      { ...sample, time: 999, latitudeE6: 100 },
      { ...sample, time: 1001, longitudeE6: -180000001 },
      { ...sample, time: 1301 },
      { ...sample, time: 1002, latitudeE6: NaN },
      { ...sample, time: 1003, latitudeE6: -90000001 },
      { ...sample, source: SELF },
      { ...sample, source: other },
    ],
    () => true,
    1000
  )
  expect(result).toEqual([
    { source: BOB, via: null, time: 1000, latitude: 0, longitude: 0, accuracy: 0 },
    { source: other, via: BOB, time: 1000, latitude: 0, longitude: 0, accuracy: 0 },
  ])
  expect(
    mergeLocations(result, other, SELF, [{ ...sample, source: BOB, time: 1100 }], () => true, 1100)
  ).toHaveLength(3)
})
it('only accepts verified and allowed packets, consumes telemetry without an empty chat or a response', async () => {
  const rns = useReticulumStore(),
    routes = useMeshRoutesStore()
  expect(await rns.start()).toBeNull()
  const packet = {
    kind: 'message',
    from: BOB,
    id: 'aa'.repeat(32),
    timestamp: 1000,
    content: '',
    title: '',
    method: 'direct',
    signed: true,
    fields: { locations: [sample, { ...sample, source: other }] },
  }
  const done = trackIncoming()
  h.rns.onEvent!({ ...packet, signed: false, signature: 'unknown' })
  expect(rns.positions).toHaveLength(0)
  h.rns.onEvent!({ ...packet, fields: {}, receipt: 'cd'.repeat(32) })
  expect(h.rns.stored).not.toHaveBeenCalled()
  routes.setLxmfRule(BOB, 'block')
  h.rns.onEvent!(packet)
  expect(rns.positions).toHaveLength(0)
  routes.setLxmfRule(BOB, null)
  routes.setLxmfRule(other, 'block')
  h.rns.onEvent!({ ...packet, receipt: 'ef'.repeat(32) })
  await done()
  expect(rns.positions).toHaveLength(1)
  expect(useMeshChatStore().dialogs).toHaveLength(0)
  expect(h.rns.stored).toHaveBeenCalledOnce()
  expect(h.rns.send).not.toHaveBeenCalled()
  const callback = h.rns.onEvent!
  await rns.reset()
  callback(packet)
  expect(rns.positions).toEqual([])
})
it('combines the three live sessions, skips expired waypoints and isolates owners', () => {
  const mt = { ...useMeshtasticConnectionStore() },
    mc = { ...useMeshConnectionStore() },
    rns = { ...useReticulumStore() }
  const owner = h.auth.address!
  Object.assign(mt, {
    sessionOwner: owner,
    self: { nodeNum: 1 },
    status: 'connected',
    nodes: [{ num: 2, position: { latitude: 1, longitude: 2, time: 100, precisionBits: 14 } }],
    measurements: {
      points: [
        { id: 3, from: 2, latitude: 2, longitude: 1, expire: 150 },
        { id: 4, from: 2, latitude: 0, longitude: 1, expire: 50 },
      ],
    },
  })
  Object.assign(mc, {
    sessionOwner: owner,
    status: 'connected',
    self: { publicKey: '01'.repeat(32) },
    contacts: [{ type: 1, lat: 0, lon: 1, publicKey: '23'.repeat(32) }],
  })
  Object.assign(rns, {
    sessionOwner: owner,
    status: 'running',
    address: SELF,
    positions: mergeLocations([], BOB, SELF, [sample], () => true, 1000),
  })
  const data = mapData(owner, mt, mc, rns, () => true, 100)
  expect(data.points).toHaveLength(4)
  expect(data.recipients.size).toBe(3)
  expect(data.points.find((p) => p.bits)?.bits).toBe(14)
  expect(mapData('new', mt, mc, rns, () => true, 100).points).toEqual([])
  expect(mapData('new', mt, mc, rns, () => true, 100).recipients.size).toBe(0)
  expect(mapData(owner, mt, mc, rns, () => false, 100).points).toHaveLength(3)
})
it('never sends unrounded precision, implicit defaults or invalid input', () => {
  expect(geoMessage('0', '-1,23456', 2)).toBe('geo:0.00,-1.23')
  for (const value of ['', ' ', '0x10', '-91', '1e2', 'NaN'])
    expect(geoMessage(value, '1', 2)).toBe('')
  expect(geoMessage('0', '180.1', 2)).toBe('')
  expect(geoMessage('1', '2', 0)).toBe('')
})
