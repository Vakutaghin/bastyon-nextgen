import type { Page, Route } from '@playwright/test'
import { parseRecord } from '../../src/helpers/ipfs/ipns-names'
export const REPORT = {
  cid: 'bafybeier6ud42ptljtfaxrdlknktw54b7ohfpg5h33mosxpxjndxs7xzvm',
  name: 'Отчёт за май.pdf',
  size: 120_000,
  addedAt: Date.parse('2026-10-20T10:00:00Z'),
}
export const REPORT_V2 = {
  cid: 'bafybeifson4pvbi2mutnpylre426pghwfo6wszesnksilpofbap6imhl6e',
  name: 'Отчёт за май v2.pdf',
  size: 130_000,
  addedAt: Date.parse('2026-10-21T10:00:00Z'),
}
export const SECRET = {
  ...REPORT,
  cid: 'bafkreihfcegubxdrpkij2p6gtgcbq5ygjq6hsnzycw46zk7cvoppsfyagu',
  name: 's.pdf',
  key: 'k',
}

/** delegated routing в памяти. */
export class Routing {
  readonly records = new Map<string, Uint8Array>()

  async handle(route: Route): Promise<void> {
    const request = route.request()
    const name = new URL(request.url()).pathname.split('/').pop() ?? ''
    const cors = { 'Access-Control-Allow-Origin': '*' }
    if (request.method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'PUT',
          'Access-Control-Allow-Headers': 'content-type',
        },
      })
    }
    if (request.method() === 'PUT') {
      const bytes = new Uint8Array(request.postDataBuffer() ?? [])
      const incoming = await parseRecord(name, bytes)
      const stored = this.records.get(name)
      if (stored && (await parseRecord(name, stored)).sequence >= incoming.sequence) {
        return route.fulfill({ status: 400, headers: cors, body: 'older record' })
      }
      this.records.set(name, bytes)
      return route.fulfill({ status: 200, headers: cors })
    }
    const bytes = this.records.get(name)
    return bytes
      ? route.fulfill({
          status: 200,
          headers: { ...cors, 'Content-Type': 'application/vnd.ipfs.ipns-record' },
          body: Buffer.from(bytes),
        })
      : route.fulfill({
          status: 200,
          headers: { ...cors, 'Content-Type': 'text/plain' },
          body: 'routing: not found',
        })
  }

  async value(name: string): Promise<{ value: string; sequence: bigint }> {
    return parseRecord(name, this.records.get(name) as Uint8Array)
  }
}

/** Команды ipfs_* — от «компьютера» с работающей нодой и тремя файлами. */
export async function installTauriMock(
  page: Page,
  kuboPuts: string[],
  override?: (
    cmd: string,
    args: Record<string, unknown>
  ) => { value?: unknown; error?: string } | undefined
): Promise<void> {
  await page.exposeFunction('__ipfsBridge', (cmd: string, args: string) => {
    const a = JSON.parse(args) as Record<string, unknown>
    const result = override?.(cmd, a)
    if (result) return result
    switch (cmd) {
      case 'offline_list':
        return { value: [] }
      case 'ipfs_status':
        return {
          value: {
            status: 'running',
            gateway_port: 8080,
            installed: true,
            update_available: false,
          },
        }
      case 'ipfs_shares':
        return { value: [REPORT_V2, REPORT, SECRET] }
      case 'ipfs_pin_service_status':
        return { value: false }
      case 'ipfs_name_put':
        kuboPuts.push(a.name as string)
        return { value: null }
      default:
        return { value: null }
    }
  })
  await page.evaluate(() => {
    let next = 1
    const internals = {
      transformCallback: () => next++,
      unregisterCallback: () => {},
      async invoke(cmd: string, args: Record<string, unknown> = {}) {
        const bridge = (
          window as unknown as {
            __ipfsBridge: (c: string, a: string) => Promise<{ value?: unknown; error?: string }>
          }
        ).__ipfsBridge
        const result = await bridge(cmd, JSON.stringify(args ?? {}))
        if (result.error) throw result.error
        return result.value
      },
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    }
    Object.assign(window, { __TAURI_INTERNALS__: internals })
    // Стор IPFS создан при запуске, до подмены, и решил, что он в браузере.
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: {
          config: { globalProperties: { $pinia: { _s: Map<string, { available: boolean }> } } }
        }
      }
    ).__vue_app__
    const ipfs = app.config.globalProperties.$pinia._s.get('ipfs')
    if (ipfs) ipfs.available = true
  })
}
