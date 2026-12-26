import { expect, type Page } from '@playwright/test'
import { FakeAir, FakeCompanion } from '../../src/mesh/meshcore/testing/fake-companion'
import { FakeMeshAir, FakeMeshtasticDevice } from '../../src/mesh/meshtastic/testing/fake-device'
import { installTauriMock, meshcorePort, meshtasticPort, RadioBridge, RnsBridge } from './mock-mesh'
import type { MeshNet } from '../../src/mesh/binding'

const corePort = '/dev/meshcore'
const mtPort = '/dev/meshtastic'

/** Keep the two sets of radios across page restarts. No shared client state. */
export function pair() {
  const air = new FakeAir()
  const mtAir = new FakeMeshAir()
  const devices = (name: string) => ({
    core: new FakeCompanion(air, { name }),
    mt: new FakeMeshtasticDevice(mtAir, { longName: name }),
  })
  const a = devices('North')
  const b = devices('South')
  FakeCompanion.introduce(a.core, b.core)
  a.mt.learn(b.mt)
  b.mt.learn(a.mt)
  let serial = 0
  return async (left: Page, right: Page) => {
    async function end(page: Page, device: typeof a) {
      const address = await page.evaluate(async () => {
        const path = '/src/mesh/store/mesh-routes-store.ts'
        return (await (await import(path)).useMeshRoutesStore().ownBinding()).dest as string
      })
      const radio = new RadioBridge(
        page,
        (path) => (path === corePort ? meshcorePort(device.core) : meshtasticPort(device.mt)),
        [corePort, mtPort]
      )
      return { address, page, radio, rns: new RnsBridge(page) }
    }
    const one = await end(left, a)
    const two = await end(right, b)
    expect(one.address).not.toBe(two.address)
    for (const [src, dst] of [
      [one, two],
      [two, one],
    ] as const) {
      await installTauriMock(src.page, {
        async invoke(cmd, args) {
          if (cmd.startsWith('plugin:event|')) return { value: 1 }
          if (cmd.startsWith('radio_')) return src.radio.invoke(cmd, args)
          if (cmd === 'rns_send') {
            if (args.to !== dst.address) return { error: 'wrong recipient' }
            const id = (++serial).toString(16).padStart(64, '0')
            dst.rns.emit({
              kind: 'message',
              id,
              from: src.address,
              title: '',
              content: args.content,
              attachments: args.attachments,
              custom: args.custom,
              timestamp: Math.floor(Date.now() / 1000),
              signed: true,
              signature: 'verified',
              method: 'direct',
            })
            src.rns.emit({ kind: 'state', id, state: 'delivered' })
            return { value: { id } }
          }
          const result = await src.rns.invoke(cmd, args)
          if (cmd === 'rns_start')
            return { value: { address: src.address, codec2: true, identityHash: 'b2'.repeat(16) } }
          return result
        },
      })
    }
    return async (net: MeshNet, start = true) => {
      for (const page of [left, right]) {
        const result = await page.evaluate(
          async ({ net, start, corePort, mtPort }) => {
            const path =
              net === 'lxmf'
                ? '/src/mesh/store/reticulum-store.ts'
                : net === 'meshcore'
                  ? '/src/mesh/store/mesh-connection-store.ts'
                  : '/src/mesh/store/meshtastic-connection-store.ts'
            const mod = await import(path)
            if (net === 'lxmf')
              return start ? mod.useReticulumStore().start() : mod.useReticulumStore().stop()
            const store =
              net === 'meshcore' ? mod.useMeshConnectionStore() : mod.useMeshtasticConnectionStore()
            return start
              ? store.connect({ transport: 'serial', path: net === 'meshcore' ? corePort : mtPort })
              : store.disconnect()
          },
          { net, start, corePort, mtPort }
        )
        if (start) expect(result).toBeNull()
      }
    }
  }
}
