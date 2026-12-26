import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf'
import { Mesh, Telemetry, StoreForward } from '@meshtastic/protobufs'
import { expect, it, afterEach, vi } from 'vitest'
import { PortNum } from './codec'
import { MeshtasticSession } from './session'
import { FakeMeshAir, FakeMeshtasticDevice } from './testing/fake-device'
import { randomPsk } from './channels'
import { encodeStreamPacket } from './framing'

const now = Math.floor(Date.now() / 1000)
let s: MeshtasticSession
afterEach(async () => {
  await s?.close()
})
async function world(timeout = 5000) {
  const air = new FakeMeshAir()
  const a = new FakeMeshtasticDevice(air, { longName: 'TestA' })
  const b = new FakeMeshtasticDevice(air, { longName: 'TestB' })
  a.learn(b)
  const key = randomPsk()
  a.setChannel(1, 'Test', key)
  b.setChannel(1, 'Test', key)
  s = await MeshtasticSession.open(a.connect(), { setClock: false, diagnosticsTimeoutMs: timeout })
  let id = 10
  async function inject(
    portnum: number,
    payload: Uint8Array,
    requestId = 0,
    extra: Partial<
      Pick<Mesh.MeshPacket, 'from' | 'to' | 'rxSnr' | 'rxRssi' | 'hopStart' | 'hopLimit' | 'id'>
    > = {}
  ) {
    a.inject({
      from: b.nodeNum,
      to: a.nodeNum,
      rxTime: now,
      id: ++id,
      channel: 1,
      ...extra,
      payloadVariant: { case: 'decoded', value: { portnum, payload, requestId } },
    })
    await Promise.resolve()
  }
  function packet() {
    const v = a.received.slice(-1)[0]!.payloadVariant
    if (v.case !== 'packet' || v.value.payloadVariant.case !== 'decoded') throw Error('packet')
    return {
      id: v.value.id,
      d: v.value.payloadVariant.value,
      frame: encodeStreamPacket(toBinary(Mesh.ToRadioSchema, a.received.slice(-1)[0]!)).length,
    }
  }
  return { a, b, inject, packet }
}

it('keeps zero readings, missing fields, sensor timestamps and external power separate', async () => {
  const { a, b, inject } = await world()
  const measure = async (
    init: MessageInitShape<typeof Telemetry.TelemetrySchema>,
    from = b.nodeNum
  ) =>
    inject(
      PortNum.TELEMETRY_APP,
      toBinary(Telemetry.TelemetrySchema, create(Telemetry.TelemetrySchema, init)),
      0,
      { from }
    )
  await measure({
    time: now - 100,
    variant: {
      case: 'deviceMetrics',
      value: { batteryLevel: 0, voltage: 0, airUtilTx: 0, channelUtilization: 1.5 },
    },
  })
  await measure({
    time: now - 200,
    variant: { case: 'deviceMetrics', value: { voltage: 13, batteryLevel: 70 } },
  })
  await measure({ time: now, variant: { case: 'deviceMetrics', value: { airUtilTx: 3 } } })
  await measure({
    time: now - 7200,
    variant: {
      case: 'environmentMetrics',
      value: { relativeHumidity: 0, temperature: -3, barometricPressure: 1002 },
    },
  })
  await measure({ time: now + 86400, variant: { case: 'deviceMetrics', value: { voltage: 50 } } })
  expect(s.node(b.nodeNum)?.metrics).toEqual({
    battery: { value: 0, time: now - 100 },
    voltage: { value: 0, time: now - 100 },
    load: { value: 1.5, time: now - 100 },
    airtime: { value: 3, time: now },
    humidity: { value: 0, time: now - 7200 },
    temperature: { value: -3, time: now - 7200 },
    pressure: { value: 1002, time: now - 7200 },
  })
  const battery = vi.fn()
  s.on('battery', battery)
  await measure({ variant: { case: 'deviceMetrics', value: { batteryLevel: 101 } } }, a.nodeNum)
  expect(battery).toHaveBeenCalledWith(101, null)
})

it('matches both directions by request and peer, retaining routes across neighbor snapshots', async () => {
  const { a, b, inject, packet } = await world()
  const update = () =>
    inject(
      PortNum.NEIGHBORINFO_APP,
      toBinary(
        Mesh.NeighborInfoSchema,
        create(Mesh.NeighborInfoSchema, { nodeId: b.nodeNum, neighbors: [{ nodeId: 99, snr: 0 }] })
      )
    )
  await update()
  expect(s.measurements.edges).toMatchObject([{ from: 99, to: b.nodeNum, snr: 0 }])
  await s.requestDiagnostics('trace', b.nodeNum)
  const { id } = packet()
  const raw = toBinary(
    Mesh.RouteDiscoverySchema,
    create(Mesh.RouteDiscoverySchema, {
      route: [99, 99],
      snrTowards: [0, -128, 5],
      routeBack: [0xffffffff],
      snrBack: [3],
    })
  )
  await inject(PortNum.TRACEROUTE_APP, raw, id, { from: 3 })
  await inject(PortNum.TRACEROUTE_APP, raw, id + 1)
  expect(s.measurements.trace?.state).toBe('waiting')
  await inject(PortNum.TRACEROUTE_APP, raw, id)
  await update()
  const route = s.measurements.routes.get(b.nodeNum)!
  expect(route.forward.loop).toBe(true)
  expect(route.forward.edges.map((e) => e.snr)).toEqual([0, null, 1.25])
  expect(route.back.partial).toBe(true)
  expect(route.back.edges[1]?.to).toBe(a.nodeNum)
  expect(route.back.edges[0]?.snr).toBeNull()
  await s.requestDiagnostics('trace', b.nodeNum)
  await inject(PortNum.TRACEROUTE_APP, new Uint8Array(), packet().id)
  expect(s.measurements.routes.get(b.nodeNum)?.back).toMatchObject({ partial: true, edges: [] })
})
it('filters expired points and displays range samples without sending positions', async () => {
  const { a, b, inject } = await world()
  const point = (expire: number, latitudeI = 0) =>
    inject(
      PortNum.WAYPOINT_APP,
      toBinary(
        Mesh.WaypointSchema,
        create(Mesh.WaypointSchema, { id: 42, expire, latitudeI, longitudeI: 1e7, name: 'Lab' })
      )
    )
  await point(now + 30)
  expect(s.measurements.points[0]).toMatchObject({ id: 42, latitude: 0, longitude: 1, channel: 1 })
  await point(now + 30, 91e7)
  expect(s.measurements.points[0]?.latitude).toBe(0)
  await point(now - 1)
  expect(s.measurements.points).toEqual([])
  const range = () =>
    inject(PortNum.RANGE_TEST_APP, new TextEncoder().encode('seq 0'), 0, {
      id: 80,
      rxSnr: 0,
      rxRssi: -95,
      hopStart: 3,
      hopLimit: 3,
    })
  await range()
  expect(s.measurements.range[0]?.meters).toBeNull()
  for (const [from, longitudeI] of [
    [a.nodeNum, 1e7],
    [b.nodeNum, 1.01e7],
  ] as const)
    await inject(
      PortNum.POSITION_APP,
      toBinary(Mesh.PositionSchema, create(Mesh.PositionSchema, { latitudeI: 0, longitudeI })),
      0,
      { from }
    )
  await inject(PortNum.RANGE_TEST_APP, new TextEncoder().encode('seq 1'), 0, {
    rxSnr: 0,
    rxRssi: -95,
    hopStart: 3,
    hopLimit: 3,
  })
  await range()
  expect(s.measurements.range).toHaveLength(2)
  expect(s.measurements.range[0]).toMatchObject({
    meters: 1112,
    seq: 1,
    hops: 0,
    snr: 0,
    rssi: -95,
  })
  expect(a.received).toHaveLength(1)
})

it('bounds history requests, times out unsupported commands and measures control frames', async () => {
  const { b, inject, packet } = await world(25)
  await expect(s.requestDiagnostics('history', b.nodeNum, 0)).rejects.toThrow('channel_not_found')
  await s.requestDiagnostics('history', b.nodeNum, 1, 60)
  const { frame, d } = packet()
  const req = fromBinary(StoreForward.StoreAndForwardSchema, d.payload)
  expect(req).toMatchObject({ rr: 65, variant: { case: 'history', value: { window: 60 } } })
  expect(s.measurements.txBytes).toBe(d.payload.length)
  await vi.waitFor(() => expect(s.measurements.history?.state).toBe('unavailable'))
  await s.requestDiagnostics('history', b.nodeNum, 1, 60)
  const payload = toBinary(
    StoreForward.StoreAndForwardSchema,
    create(StoreForward.StoreAndForwardSchema, { rr: 5 })
  )
  await inject(PortNum.STORE_FORWARD_APP, payload)
  expect(s.measurements.history?.state).toBe('unavailable')
  expect(s.measurements.rxBytes).toBe(payload.length)
  await s.requestDiagnostics('trace', b.nodeNum)
  expect(packet().d.payload).toHaveLength(0)
  expect([packet().frame, frame, d.payload.length, payload.length]).toEqual([31, 41, 6, 2])
})
