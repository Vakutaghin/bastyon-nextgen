import { describe, it, expect, vi } from 'vitest'
import { FakeAir, FakeCompanion, FakeRepeater } from './testing/fake-companion'
import { MeshCoreSession } from './session'
import { CMD } from './constants'
import { parseContact, contactLink, contactState, pathNodes, newContact } from './contacts'
import { accessMs, sensorReadings, statusReadings } from './repeater'
import { settingsOf } from './settings'

async function world(protocol = 13) {
  const air = new FakeAir()
  const local = new FakeCompanion(air, {
    name: 'Local',
    model: 'T-Echo',
    protocol,
    firmware: 'v1.17.1',
    maxChannels: 40,
    autoAdd: false,
  })
  const peer = new FakeRepeater(air, {
    name: 'Hill',
    firmware: 'v1.16.0',
    publicKey: 'ab'.repeat(32),
  })
  peer.meet(local)
  local.flags = 0x35
  local.multiAcks = 1
  local.telemetry = 0x15
  local.repeat = true
  const key = peer.publicKey
  const open = () =>
    MeshCoreSession.open(local.connect('ble'), { pollIntervalMs: 0, loginMinWaitMs: 100 })
  const s = await open()
  return { air, local, peer, s, key, open }
}
describe('Companion settings', () => {
  it('persists RF and explicit location, then omits coordinates from announcements without changing other flags', async () => {
    const { s, local, peer, open } = await world()
    const settings = {
      ...settingsOf(s.self),
      radioFreq: 869.495,
      radioSf: 7,
      radioCr: 6,
      radioBw: 125,
      txPower: -3,
      lat: 0,
      lon: -12.25,
      location: true,
    }
    await s.configure(settings)
    expect(local.repeat).toBe(true)
    expect(local.received.some((f) => f[0] === CMD.SEND_SELF_ADVERT)).toBe(false)
    await s.sendAdvert(false)
    expect(peer.contacts[0]!.lon).toBe(-12250000)
    await s.close()
    const again = await open()
    expect(settingsOf(again.self)).toEqual(settings)
    await again.configure({ ...settings, location: false })
    await again.sendAdvert(true)
    expect(peer.contacts[0]!.lon).toBe(0)
    expect(local).toMatchObject({ flags: 0x35, telemetry: 0x15, multiAcks: 1, lon: -12250000 })
    await again.close()
  })
  it('validates before writing, reads back partial failure and refuses unknown layouts', async () => {
    const { s, local } = await world(14)
    const v = settingsOf(s.self)
    const n = local.received.length
    for (const patch of [
      { radioSf: 4 },
      { radioCr: 9 },
      { radioFreq: 100 },
      { radioBw: 0 },
      { txPower: 23 },
      { location: true, lat: -91 },
      { location: true, lon: 181 },
    ]) {
      await expect(s.configure({ ...v, ...patch })).rejects.toThrow()
    }
    expect(local.received).toHaveLength(n)
    local.reject.add(CMD.SET_RADIO_TX_POWER)
    await expect(s.configure({ ...v, radioSf: 10, txPower: 5, location: true })).rejects.toThrow()
    expect(s.self).toMatchObject({ radioSf: 10, txPower: 22, advertLocPolicy: 0 })
    await s.close()
    const old = await world(2)
    await expect(old.s.configure({ ...v, radioSf: 9 })).rejects.toThrow()
    await old.s.close()
  })
})
describe('Contact links and paths', () => {
  const card = { name: 'Station + B', type: 1, publicKey: '67'.repeat(32) }
  it('strictly validates official URI, checks full key at write time, shares stored advert only', async () => {
    const link = contactLink(card)
    expect(parseContact(link)).toEqual(card)
    for (const bad of [
      link + '&type=1',
      link.slice(0, -1) + '6',
      link.replace('67', 'xy'),
      link.replace('Station', '%ff'),
      link.replace('contact', 'channel'),
    ])
      expect(parseContact(bad)).toBeNull()
    const { s, air, local, key, peer } = await world()
    const listener = new FakeCompanion(air, { name: 'Listener' })
    await s.importCard(card)
    await s.importCard(card)
    expect(local.received.filter((f) => f[0] === CMD.ADD_UPDATE_CONTACT)).toHaveLength(1)
    await expect(s.importCard({ ...card, name: 'Changed' })).rejects.toThrow()
    expect(
      contactState(
        { ...card, publicKey: card.publicKey.slice(0, -1) + 'a' },
        s.self.publicKey,
        s.contacts.values()
      )
    ).toBe('ambiguous')
    await expect(s.importCard({ ...card, publicKey: s.self.publicKey })).rejects.toThrow()
    await s.shareContact(key)
    expect(listener.contacts[0]?.publicKey).toBe(peer.publicKey)
    await expect(s.shareContact(card.publicKey)).rejects.toThrow()
    await s.close()
  })
  it('resolves 2-byte paths, keeps ambiguous hashes, missing routes, direct links and stale paths distinct', async () => {
    const { s, key, local } = await world()
    const entry = local.contacts[0]!
    expect(pathNodes(s.contacts.get(key)!, [], local.time)).toBeNull()
    entry.outPathLen = 0
    await s.reloadContacts()
    expect(pathNodes(s.contacts.get(key)!, [], local.time)?.hops).toEqual([])
    entry.outPathLen = 0x42
    entry.path = '6767bbbb'
    await s.reloadContacts()
    const c = s.contacts.get(key)!
    const peers = [newContact(card)]
    expect(pathNodes(c, peers, local.time)?.hops[0]?.peer?.name).toBe(card.name)
    peers.push(newContact({ ...card, publicKey: '6767' + '33'.repeat(30) }))
    expect(pathNodes(c, peers, entry.lastMod + 86500)).toMatchObject({
      stale: true,
      hops: [
        { ambiguous: true, peer: undefined },
        { prefix: 'bbbb', peer: undefined },
      ],
    })
    await s.close()
  })
})
describe('Repeater', () => {
  it('requires login and gates commands by role, ACL level and expiry', async () => {
    const { s, key, peer, local } = await world()
    await expect(s.loginRepeater(key, 'wrong')).rejects.toThrow()
    await expect(s.queryRepeater(key, 'status')).rejects.toThrow()
    const guest = await s.loginRepeater(key, '')
    expect(guest).toMatchObject({ admin: false, level: 2 })
    peer.queue = 4
    expect(await s.queryRepeater(key, 'status')).toEqual(
      expect.arrayContaining([
        { label: 'queue', value: 4 },
        { label: 'SNR', value: -2.25, unit: 'dB' },
      ])
    )
    expect(await s.queryRepeater(key, 'sensors')).toContainEqual({
      channel: 2,
      label: 'temperature',
      value: -2.5,
      unit: '°C',
    })
    expect(await s.queryRepeater(key, 'trace')).toHaveLength(2)
    await expect(s.queryRepeater(key, 'version')).rejects.toThrow()
    expect(local.received.filter((f) => f[0] === CMD.SEND_TXT_MSG)).toHaveLength(0)
    const admin = await s.loginRepeater(key, 'admin')
    expect(await s.queryRepeater(key, 'version')).toEqual([{ label: 'version', value: 'v1.16.0' }])
    local.reject.add(CMD.SEND_TELEMETRY_REQ)
    await expect(s.queryRepeater(key, 'sensors')).rejects.toMatchObject({ errCode: 1 })
    const now = vi.spyOn(Date, 'now').mockReturnValue(admin.until + accessMs)
    try {
      await expect(s.queryRepeater(key, 'status')).rejects.toThrow()
    } finally {
      now.mockRestore()
    }
    await s.close()
  })
  it('disallows unsupported commands and overlapping RF requests, clears upon disconnect', async () => {
    const { s, key, peer } = await world(6)
    peer.level = 0
    await s.loginRepeater(key, '')
    await expect(s.queryRepeater(key, 'trace')).rejects.toThrow()
    await expect(s.queryRepeater(key, 'sensors')).rejects.toThrow()
    peer.members.clear()
    const waiting = s.queryRepeater(key, 'status')
    await expect(s.queryRepeater(key, 'status')).rejects.toThrow('busy')
    await expect(waiting).rejects.toMatchObject({ code: 'timeout' })
    await s.close()
    await expect(s.queryRepeater(key, 'status')).rejects.toThrow()
    expect(sensorReadings(new Uint8Array([1, 100, 1, 2, 3, 4, 2, 101, 1, 2]))).toEqual([
      { channel: 2, label: 'lux', unit: 'lx', value: 258 },
    ])
    expect(() => sensorReadings(new Uint8Array([1, 103, 1]))).toThrow()
    expect(() => statusReadings(new Uint8Array(23))).toThrow()
  })
})

describe('MeshCore regression checks', () => {
  it('only delivers a private channel to the radio with the matching key', async () => {
    const air = new FakeAir()
    const channel = { name: 'Team', secret: 'ab'.repeat(16) }
    const radios = await Promise.all(
      [channel, channel, { ...channel, secret: 'cd'.repeat(16) }].map((ch, i) =>
        MeshCoreSession.open(
          new FakeCompanion(air, { name: 'Station' + i, channels: [ch] }).connect(),
          { pollIntervalMs: 0 }
        )
      )
    )
    const [sender, receiver, other] = radios
    const got = vi.fn(),
      ignored = vi.fn()
    receiver!.on('message', got)
    other!.on('message', ignored)
    expect(sender!.channels[0]!.kind).toBe('private')
    await sender!.sendChannel(sender!.channels[0]!, 'test', 101)
    await vi.waitFor(() =>
      expect(got).toHaveBeenCalledWith(expect.objectContaining({ kind: 'channel', text: 'test' }))
    )
    expect(ignored).not.toHaveBeenCalled()
    await Promise.all(radios.map((s) => s.close()))
  })

  it('discards an in-flight login on local logout and blocks ambiguous routes', async () => {
    const { s, key, local } = await world()
    const pending = s.loginRepeater(key, 'admin')
    s.logoutRepeater()
    await expect(pending).rejects.toThrow()
    await expect(s.queryRepeater(key, 'version')).rejects.toThrow()
    local.contacts.push({ ...local.contacts[0]!, publicKey: key.slice(0, 12) + 'ff'.repeat(26) })
    await s.reloadContacts()
    const before = local.received.length
    await expect(s.loginRepeater(key, 'admin')).rejects.toThrow()
    expect(await s.sendDirect(key, 'test', 12, () => {})).toBe('failed')
    expect(local.received.length).toBe(before)
    await s.close()
  })

  it('checks an imported card against the updated table on the device', async () => {
    const { s, local } = await world()
    const copy = { ...local.contacts[0]!, publicKey: '11'.repeat(32) }
    local.contacts.push(copy)
    await expect(s.importCard({ ...copy, name: 'Changed' })).rejects.toThrow()
    expect(local.received.some((f) => f[0] === CMD.ADD_UPDATE_CONTACT)).toBe(false)
    await s.close()
  })
})
