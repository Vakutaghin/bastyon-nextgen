import { describe, it, expect } from 'vitest'
import { parsePocketnetPayload } from './parse-pocketnet-payload'
import type { Transaction } from '@/types/rpc-responses/get-transactions'

function txOf(type: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    txid: 'tx',
    type,
    height: 100,
    blockHash: 'b',
    nTime: 0,
    vin: [],
    vout: [],
    ...extra,
  }
}

describe('parsePocketnetPayload', () => {
  it('parses Post (200)', () => {
    const tx = txOf(200, {
      s1: 'PTestWallet0',
      s2: '1'.repeat(64),
      s3: '2'.repeat(64),
    })
    expect(parsePocketnetPayload(tx)).toEqual({
      kind: 'post',
      type: 200,
      author: 'PTestWallet0',
      postId: '1'.repeat(64),
    })
  })

  it('parses Comment (204) with parent post', () => {
    const tx = txOf(204, {
      s1: 'PTestWallet1',
      s2: '3'.repeat(64),
      s3: '4'.repeat(64),
    })
    const p = parsePocketnetPayload(tx)
    expect(p?.kind).toBe('comment')
    if (p?.kind === 'comment') {
      expect(p.parentPostId).toBe('4'.repeat(64))
    }
  })

  it('parses UpvoteShare (300) with value', () => {
    const tx = txOf(300, {
      s1: 'PTestWallet2',
      s2: '5'.repeat(64),
      i1: 5,
    })
    const p = parsePocketnetPayload(tx)
    expect(p).toEqual({
      kind: 'upvote-share',
      type: 300,
      voter: 'PTestWallet2',
      postId: '5'.repeat(64),
      value: 5,
    })
  })

  it('parses cScore (301) with positive/negative value', () => {
    const txPos = txOf(301, { s1: 'Pabc', s2: 'commentid', i1: 1 })
    expect(parsePocketnetPayload(txPos)).toMatchObject({ kind: 'c-score', value: 1 })

    const txNeg = txOf(301, { s1: 'Pabc', s2: 'commentid', i1: -1 })
    expect(parsePocketnetPayload(txNeg)).toMatchObject({ kind: 'c-score', value: -1 })
  })

  it('parses subscribe/unsubscribe variants', () => {
    expect(parsePocketnetPayload(txOf(302, { s1: 'PA', s2: 'PB' }))).toMatchObject({
      kind: 'subscribe',
      isUnsubscribe: false,
      isPrivate: false,
      from: 'PA',
      to: 'PB',
    })
    expect(parsePocketnetPayload(txOf(303, { s1: 'PA', s2: 'PB' }))).toMatchObject({
      kind: 'subscribe',
      isUnsubscribe: false,
      isPrivate: true,
    })
    expect(parsePocketnetPayload(txOf(304, { s1: 'PA', s2: 'PB' }))).toMatchObject({
      kind: 'subscribe',
      isUnsubscribe: true,
      isPrivate: false,
    })
  })

  it('parses block / unblock', () => {
    expect(parsePocketnetPayload(txOf(305, { s1: 'PA', s2: 'PB' }))).toMatchObject({
      kind: 'block-user',
      isUnblock: false,
    })
    expect(parsePocketnetPayload(txOf(306, { s1: 'PA', s2: 'PB' }))).toMatchObject({
      kind: 'block-user',
      isUnblock: true,
    })
  })

  // Как буст 9a25a95b… на mainnet: сдача бустеру, сумма буста — комиссия.
  it('parses Boost (208): amount = inputs − outputs', () => {
    const tx = txOf(208, {
      s1: 'Pbooster',
      s2: 'postid',
      vin: [
        { txid: 'a', vout: 0, address: 'Pbooster', value: 5 },
        { txid: 'b', vout: 1, address: 'Pbooster', value: 2.81236681 },
      ],
      vout: [
        { n: 0, value: 0, scriptPubKey: { addresses: [''], hex: '6a0c636f6e74656e74426f6f7374' } },
        { n: 1, value: 3.31236681, scriptPubKey: { addresses: ['Pbooster'], hex: '' } },
      ],
    })
    const p = parsePocketnetPayload(tx)
    expect(p).toMatchObject({ kind: 'boost', booster: 'Pbooster', postId: 'postid', amount: 4.5 })
  })

  it('307 — жалоба, не буст', () => {
    expect(parsePocketnetPayload(txOf(307, { s1: 'PA', s2: 'postid' }))).toBeNull()
  })

  it('parses AccountSetting (100)', () => {
    const tx = txOf(100, { s1: 'PTestWallet3' })
    expect(parsePocketnetPayload(tx)).toMatchObject({
      kind: 'account',
      isSetting: true,
      account: 'PTestWallet3',
    })
  })

  it('returns null for unknown type', () => {
    expect(parsePocketnetPayload(txOf(999, { s1: 'P' }))).toBeNull()
  })

  it('returns null for PoS reward (type=3)', () => {
    // Type 3 не имеет Pocketnet-payload-смысла — это просто стейк.
    expect(parsePocketnetPayload(txOf(3))).toBeNull()
  })

  it('returns null when required slots are missing', () => {
    expect(parsePocketnetPayload(txOf(204, { s1: 'P', s2: 'x' }))).toBeNull() // нет s3
    expect(parsePocketnetPayload(txOf(200, { s1: 'P' }))).toBeNull() // нет s2
  })

  it('handles nullish tx', () => {
    expect(parsePocketnetPayload(null)).toBeNull()
    expect(parsePocketnetPayload(undefined)).toBeNull()
  })
})
