import type { Page, Route } from '@playwright/test'
import { ALICE, ME, CORS } from './mock-album'
const now = Math.floor(Date.now() / 1000)
const tip = 4_000_000 + Math.floor((now - 1788431552) / 57.2)
const hash = (n: number) => n.toString(16).padStart(64, 'a')
const id = 'f'.repeat(64)
const reply = (r: Route, data: unknown) =>
  r.fulfill({ headers: CORS, json: { result: 'success', data } })
function block(height: number) {
  return {
    height,
    hash: hash(height),
    time: now - (tip - height) * 57,
    ntx: height === tip ? 52 : 1,
  }
}
function transfer(height: number, n: number) {
  return {
    txid: n === 0 && height === tip ? id : hash(height * 100 + n),
    rowNumber: n,
    type: height === tip ? 300 : 1,
    s1: ALICE.address,
    s2: hash(17),
    i1: 4,
    nTime: now - 60,
    height,
    blockHash: hash(height),
    vin: [{ address: ME.address, value: 2, txid: hash(94), vout: 1 }],
    vout: [
      { n: 0, value: 1.95, scriptPubKey: { addresses: [ALICE.address, ME.address], hex: 'abc' } },
    ],
  }
}
async function useExplorer(page: Page) {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (v: string) => sessionStorage.setItem('copy', v) },
    })
  )
  const calls = {
    hashes: [] as string[],
    blocks: [] as unknown[],
    stats: 0,
    wait: Promise.resolve(),
    wrong: false,
  }
  await page.context().route(/\.pocketnet\.app:8899\/rpc\//, async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fallback()
    const method = req.url().split('/').pop()
    const params = req.postDataJSON().parameters
    if (method === 'getnodeinfo')
      return reply(r, {
        chain: 'main',
        version: '0.1-test',
        netstakeweight: 950000,
        lastblock: block(tip),
      })
    if (method === 'getcoininfo') return reply(r, { emission: 1000000 })
    if (method === 'getlastblocks')
      return reply(
        r,
        Array.from({ length: 20 }, (_, i) => block(tip - 19 + i))
      )
    if (method === 'getcompactblock') {
      calls.blocks.push(params)
      const height = params[0] ? Number.parseInt(params[0].slice(-6), 16) : params[1]
      return reply(r, {
        ...block(height),
        nTx: block(height).ntx,
        prevhash: hash(height - 1),
        nexthash: height === tip ? undefined : hash(height + 1),
        bits: '1d00ffff',
        merkleroot: hash(15),
        difficulty: 500,
      })
    }
    if (method === 'getblocktransactions') {
      const height = Number.parseInt(params[0].slice(-6), 16)
      if (height !== tip) await calls.wait
      return reply(
        r,
        Array.from({ length: Math.min(params[2], block(height).ntx) }, (_, i) =>
          transfer(height, i)
        ).reverse()
      )
    }
    if (method === 'searchbyhash') {
      calls.hashes.push(params[0])
      await calls.wait
      return reply(r, { type: params[0] === id ? 'transaction' : 'not_found' })
    }
    if (method === 'gettransactions') {
      if (params[0][0] === hash(95))
        return reply(r, [
          {
            ...transfer(tip - 1, 0),
            txid: hash(95),
            vout: [{ n: 0, value: 0, scriptPubKey: { addresses: [''], hex: '6a0568656c6c6f' } }],
          },
        ])
      const tx = transfer(tip, 0)
      return reply(r, [calls.wrong ? { ...tx, txid: hash(144) } : tx])
    }
    if (method === 'getstatisticbydays' || method === 'getstatisticbyhours') {
      calls.stats++
      const day = method === 'getstatisticbydays'
      const end = Math.floor((day ? Number(params[0]) : tip) / (day ? 1440 : 60))
      return reply(
        r,
        Object.fromEntries(
          Array.from({ length: day ? 10 : 168 }, (_, i) => [
            end - i - 1,
            { '200': 4 + i, '300': 2 },
          ])
        )
      )
    }
    return r.fallback()
  })
  return calls
}

export { tip, hash, id, reply, transfer, useExplorer }
