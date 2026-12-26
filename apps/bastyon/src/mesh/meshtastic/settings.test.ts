import { create } from '@bufbuild/protobuf'
import { Channel } from '@meshtastic/protobufs'
import { afterEach, expect, it } from 'vitest'
import { FakeMeshAir, FakeMeshtasticDevice } from './testing/fake-device'
import { MeshtasticSession } from './session'
import { decodeChannelUrl, encodeChannelUrl } from './codec'
import { randomPsk } from './channels'

const sessions: MeshtasticSession[] = []
afterEach(async () => {
  for (const s of sessions.splice(0)) await s.close()
})
const radio = () => new FakeMeshtasticDevice(new FakeMeshAir(), { longName: 'Test' })
async function open(d: FakeMeshtasticDevice) {
  const s = await MeshtasticSession.open(d.connect(), { setClock: false, adminTimeoutMs: 50 })
  sessions.push(s)
  return s
}

it('reads supported fields on reconnect and retains unrelated settings without returning passwords', async () => {
  const d = radio()
  d.network.wifiPsk = 'temporary-only'
  d.bluetooth.fixedPin = 654321
  d.channels[0]!.settings!.moduleSettings = create(Channel.ModuleSettingsSchema, { isMuted: true })
  d.lora.txEnabled = false
  const s = await open(d)
  expect(JSON.stringify(s.settings)).not.toMatch(/temporary-only|654321/)
  await s.setSection({ kind: 'device', role: 1 })
  await s.setSection({ kind: 'power', saving: true })
  await s.setSection({ kind: 'network', enabled: true, ssid: 'lab', password: 'only-test-psk' })
  await s.setSection({ kind: 'bluetooth', pin: '918273' })
  await s.setSection({
    kind: 'telemetry',
    enabled: true,
    seconds: 900,
    environment: true,
    environmentSeconds: 1200,
  })
  await s.setLoRa({ hopLimit: 5 })
  await s.setPrecision(0, 17)
  expect(d.lora.txEnabled).toBe(false)
  expect(d.network.enabledProtocols).toBe(1)
  expect(d.power.waitBluetoothSecs).toBe(60)
  expect(d.device.nodeInfoBroadcastSecs).toBe(10800)
  expect(d.channels[0]?.settings?.moduleSettings?.isMuted).toBe(true)
  expect(d.bluetooth.fixedPin).toBe(918273)
  expect(d.network.wifiPsk).toBe('only-test-psk')
  d.drop()
  const next = await open(d)
  expect(next.lora?.hopLimit).toBe(5)
  expect(next.channels[0]?.positionPrecision).toBe(17)
  expect(next.settings).toMatchObject({
    role: 1,
    saving: true,
    pinMode: 1,
    wifi: { enabled: true, ssid: 'lab' },
    telemetry: { enabled: true, seconds: 900, environment: true, environmentSeconds: 1200 },
  })
  expect(JSON.stringify(next.settings)).not.toMatch(/only-test-psk|918273/)
})
it('rejects invalid settings, unknown sections, NAK and missing ACK', async () => {
  const d = radio(),
    s = await open(d)
  const count = d.received.length
  await expect(s.setSection({ kind: 'bluetooth', pin: '12345' })).rejects.toThrow('invalid_setting')
  await expect(
    s.setSection({ kind: 'network', enabled: true, ssid: 'a', password: 'short' })
  ).rejects.toThrow('invalid_setting')
  await expect(s.setPrecision(0, 33)).rejects.toThrow('invalid_setting')
  await expect(s.setLoRa({ hopLimit: 8 })).rejects.toThrow('invalid_setting')
  expect(d.received).toHaveLength(count)
  d.rejectWrite = 1
  await expect(s.setSection({ kind: 'power', saving: true })).rejects.toMatchObject({
    code: 'rejected',
  })
  expect(s.settings.saving).toBe(false)
  d.skipAck = true
  await expect(s.setLoRa({ hopLimit: 2 })).rejects.toThrow('timeout')
  expect(s.lora?.hopLimit).toBe(3)
  d.drop()
  d.legacy = true
  const old = await open(d)
  expect(old.settings.telemetry).toBeUndefined()
  await expect(old.setSection({ kind: 'power', saving: true })).rejects.toThrow('no_config')
})

it('previews without writing and validates keys, names and capacity before a batch', async () => {
  const d = radio(),
    s = await open(d)
  const a = { name: 'Team', psk: randomPsk() }
  const share = { channels: [a, { name: 'Chat', psk: randomPsk() }], lora: null }
  const count = d.received.length
  expect((await s.previewChannels(share, 'add')).rows).toHaveLength(2)
  expect(d.received).toHaveLength(count)
  for (const url of [
    'https://meshtastic.org/e/#',
    'https://submeshtastic.org/e/#CgMSAQE',
    'https://meshtastic.org/e/#CgMSA',
    'https://meshtastic.org/e/#CgMSAQE!',
  ])
    expect(decodeChannelUrl(url)).toBeNull()
  for (const bad of [
    { ...a, name: 'x'.repeat(12) },
    { ...a, psk: new Uint8Array(12) },
  ])
    expect(decodeChannelUrl(encodeChannelUrl([bad], null))).toBeNull()
  await expect(
    s.importChannels({ channels: [a, { ...a, name: 'team', psk: randomPsk() }], lora: null })
  ).rejects.toThrow('channel_conflict')
  await expect(
    s.importChannels({
      channels: Array.from({ length: 8 }, (_, i) => ({ ...a, name: 'C' + i })),
      lora: null,
    })
  ).rejects.toThrow('channels_full')
  expect(d.received).toHaveLength(count)
  expect(await s.importChannels(share)).toEqual([1, 2])
  expect(await s.importChannels(share)).toEqual([])
  const set = decodeChannelUrl(s.channelUrl()!)!
  expect(set.channels).toHaveLength(3)
  expect(await s.importChannels(set, 'replace')).toEqual([])
  const b = { channels: [{ name: 'Team', psk: randomPsk() }], lora: null }
  await expect(s.importChannels(b)).rejects.toThrow('channel_conflict')
  expect((await s.previewChannels(b, 'replace')).removed).toEqual(['LongFast', 'Team', 'Chat'])
  await s.importChannels(b, 'replace')
  expect(s.channels.map((c) => c.name)).toEqual(['Team'])
  expect(d.channels[2]?.role).toBe(0)
})
it('rolls back a partial write and exports the effective key of an inherited secondary', async () => {
  const d = radio()
  const key = randomPsk()
  d.setChannel(0, 'Private', key)
  d.setChannel(1, 'Alias', new Uint8Array())
  const s = await open(d)
  expect(decodeChannelUrl(s.channelUrl(1)!)?.channels[0]?.psk).toEqual(key)
  const share = {
    channels: [
      { name: 'Public', psk: Uint8Array.of(1) },
      { name: 'Alias', psk: key },
    ],
    lora: null,
  }
  d.rejectWrite = 2
  await expect(s.importChannels(share, 'replace')).rejects.toMatchObject({ code: 'rejected' })
  expect(d.channels[0]?.settings?.name).toBe('Private')
  expect(d.channels[1]?.settings?.psk).toHaveLength(0)
  await s.importChannels(share, 'replace')
  expect(d.channels[1]?.settings?.psk).toEqual(key)
  expect(s.channels[1]?.kind).toBe('private')
})

it('reads independent FromRadio samples generated by Python meshtastic 2.5.12 and 2.7.11', async () => {
  const { decodeFromRadio, fromHex } = await import('./codec')
  const read = (hex: string) => decodeFromRadio(fromHex(hex))
  expect(read('2a040a020801')).toMatchObject({
    kind: 'config',
    config: { patch: { device: { role: 1 } } },
  })
  expect(read('2a063a041886a43c')).toMatchObject({
    config: { patch: { bluetooth: { fixedPin: 0 } } },
  })
  expect(read('2a0422020801')).toMatchObject({
    config: { patch: { network: { wifiEnabled: true } } },
  })
  expect(read('2a041a020801')).toMatchObject({
    config: { patch: { power: { isPowerSaving: true } } },
  })
  expect(read('520612043a020810')).toMatchObject({ channel: { positionPrecision: 16 } })
  expect(read('2a0432024005')).toMatchObject({ config: { lora: { hopLimit: 5 } } })
  expect(read('4a05320308b009')).toMatchObject({
    config: { patch: { telemetry: { deviceUpdateInterval: 1200 } } },
  })
  // Field 14 did not exist in 2.5.12.
  expect(read('4a0432027001')).toMatchObject({
    config: { patch: { telemetry: { deviceTelemetryEnabled: true } } },
  })
})

it('does not send queued text into a replaced channel slot', async () => {
  const d = radio()
  const s = await MeshtasticSession.open(d.connect(), { setClock: false, textSpacingMs: 120 })
  sessions.push(s)
  const target = { kind: 'channel' as const, index: 0 }
  await s.sendText(target, 'first', () => {})
  await new Promise((r) => setTimeout(r, 0))
  const queued = s.sendText(target, 'stale', () => {})
  const stale = expect(queued).rejects.toThrow('channel_not_found')
  await s.importChannels({ lora: null, channels: [{ name: 'New', psk: randomPsk() }] }, 'replace')
  await stale
})

it('requires a fresh handshake if rollback cannot be confirmed', async () => {
  const d = radio()
  const s = await open(d)
  d.skipAck = true
  await expect(s.addChannel('Lab', randomPsk())).rejects.toThrow('channel_partial')
  expect(s.isClosed).toBe(true)
})
