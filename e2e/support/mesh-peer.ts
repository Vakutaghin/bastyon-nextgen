import { expect, type Page } from '@playwright/test'
import {
  signBinding,
  signMeshCoreBinding,
  signMeshtasticBinding,
  type MeshNet,
} from '../../src/mesh/binding'
import { deriveRnsIdentity } from '../../src/mesh/reticulum/identity'
import { FakeAir, FakeCompanion } from '../../src/mesh/meshcore/testing/fake-companion'
import { FakeMeshAir, FakeMeshtasticDevice } from '../../src/mesh/meshtastic/testing/fake-device'
import { MeshCoreSession } from '../../src/mesh/meshcore/session'
import { MeshtasticSession } from '../../src/mesh/meshtastic/session'
import { CMD } from '../../src/mesh/meshcore/constants'
import { contact } from './mesh-matrix'
import {
  installTauriMock,
  MeshModule,
  meshcorePort,
  meshtasticPort,
  RadioBridge,
  RnsBridge,
} from './mock-mesh'

export async function meshPeer(net: MeshNet) {
  const inbox: string[] = []
  if (net === 'lxmf') {
    const binding = signBinding({
      ...contact,
      identity: await deriveRnsIdentity(contact.privateKey),
    })
    let rns: RnsBridge
    return {
      binding,
      name: 'Reticulum',
      bridge: (page: Page) => (rns = new RnsBridge(page)),
      received: () => rns.sent.map((m) => m.content),
      relations: () =>
        rns.sent.map((m) => m.custom && JSON.parse(m.custom.data).relation).filter(Boolean),
      files: () => rns.sent[0]?.attachments,
      async reply(content: string) {
        const last = rns.sent.at(-1)!
        expect(last.to).toBe(binding.dest)
        rns.emit({ kind: 'state', id: last.id, state: 'delivered' })
        rns.emit({
          kind: 'message',
          id: 'be'.repeat(32),
          from: binding.dest,
          title: '',
          content,
          timestamp: Math.floor(Date.now() / 1000),
          signed: true,
          method: 'direct',
        })
      },
      close: async () => {},
    }
  }
  if (net === 'meshcore') {
    const air = new FakeAir()
    const local = new FakeCompanion(air, { name: 'Operator' })
    const peer = new FakeCompanion(air, { name: 'MeshPilot' })
    FakeCompanion.introduce(local, peer)
    const session = await MeshCoreSession.open(peer.connect(), { pollIntervalMs: 0 })
    session.on('message', (m) => inbox.push(m.text))
    return {
      binding: await signMeshCoreBinding(contact, peer.publicKey, (text) => session.sign(text)),
      name: 'MeshCore',
      bridge: (page: Page) => new RadioBridge(page, () => meshcorePort(local)),
      received: () => inbox,
      reply: (text: string) =>
        session.sendDirect(local.publicKey, text, Math.floor(Date.now() / 1000), () => {}),
      close: () => session.close(),
    }
  }
  const air = new FakeMeshAir()
  const local = new FakeMeshtasticDevice(air, { longName: 'Operator' })
  const peer = new FakeMeshtasticDevice(air, { longName: 'MeshPilot' })
  local.learn(peer)
  peer.learn(local)
  const session = MeshtasticSession.create(peer.connect('peer'), { textSpacingMs: 0 })
  session.on('message', (m) => inbox.push(m.text))
  await session.start()
  return {
    binding: signMeshtasticBinding(
      contact,
      peer.nodeNum,
      Buffer.from(peer.user.publicKey).toString('hex')
    ),
    name: 'Meshtastic',
    bridge: (page: Page) => new RadioBridge(page, () => meshtasticPort(local)),
    received: () => inbox,
    reply: (text: string) =>
      session.sendText({ kind: 'direct', num: local.nodeNum }, text, () => {}),
    close: () => session.close(),
  }
}

export async function attachPeer(page: Page, peer: Awaited<ReturnType<typeof meshPeer>>) {
  const bridge = peer.bridge(page)
  const module = new MeshModule(false)
  let fail = false
  await installTauriMock(
    page,
    {
      async invoke(cmd, args) {
        if (cmd.startsWith('plugin:event|')) return { value: 1 }
        const write =
          cmd === 'radio_write' &&
          (peer.binding.net !== 'meshcore' || (args.data as number[])[3] === CMD.SEND_TXT_MSG)
        if (fail && (write || cmd === 'rns_send')) {
          fail = false
          return { error: 'send_failed: simulated interruption' }
        }
        return bridge.invoke(cmd, args)
      },
    },
    module
  )
  return {
    failOnce: () => {
      fail = true
    },
    async connect() {
      module.installed = true
      const error = await page.evaluate((net) => {
        type Device = {
          start: () => Promise<string | null>
          connect: (to: unknown) => Promise<string | null>
        }
        const app = document.querySelector('#app') as unknown as {
          __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, Device> } } } }
        }
        const stores = app.__vue_app__.config.globalProperties.$pinia._s
        if (net === 'lxmf') return stores.get('reticulum')!.start()
        const device = stores.get(net === 'meshcore' ? 'mesh-connection' : 'meshtastic-connection')!
        return device.connect({ transport: 'serial', path: '/dev/cu.usbserial-0001' })
      }, peer.binding.net)
      expect(error).toBeNull()
    },
  }
}
