import { describe, it, expect } from 'vitest'
import {
  formatMessageSegments,
  firstMessageLink,
  messageLinkPreview,
  trimBlankLines,
} from './message-links'
import { addressToHex } from '@nextgen/messenger/address-codec'

const TXID = 'a'.repeat(64)
const COMMENT = 'b'.repeat(64)
const ADDRESS = 'P' + '1'.repeat(33)

describe('trimBlankLines', () => {
  it('drops blank lines at the start and the end only', () => {
    expect(trimBlankLines('\n\n  \r\nhello\n\nworld\n \n\n')).toBe('hello\n\nworld')
    expect(trimBlankLines('\n  indented\n')).toBe('  indented')
    expect(trimBlankLines('plain')).toBe('plain')
    expect(trimBlankLines('\n\n')).toBe('')
  })
})

describe('inline message text', () => {
  it('keeps text, links and punctuation in order, including a balanced URL parenthesis', () => {
    const url = 'https://example.org/wiki/Test_(one)'
    expect(formatMessageSegments(`Read (${url}).`)).toEqual([
      { kind: 'text', text: 'Read (' },
      { kind: 'link', url },
      { kind: 'text', text: ').' },
    ])
    expect(firstMessageLink(`Read (${url}).`)).toBe(url)
    expect(formatMessageSegments('')).toEqual([])
  })

  it('recognizes mentions only outside links', () => {
    const token = `@${addressToHex(ADDRESS)}:bob_ng`
    const url = `https://example.org/${token}`
    expect(formatMessageSegments(`<b>Hi</b> ${token}, ${url}`)).toEqual([
      { kind: 'text', text: '<b>Hi</b> ' },
      { kind: 'mention', address: ADDRESS, name: 'bob_ng' },
      { kind: 'text', text: ', ' },
      { kind: 'link', url },
    ])
  })
})

describe('messageLinkPreview', () => {
  it.each([
    [
      `bastyon://post?s=${TXID}&c=${COMMENT}`,
      { kind: 'post', target: { txid: TXID, commentId: COMMENT } },
    ],
    [
      `https://bastyon.com/index?v=${TXID}`,
      { kind: 'post', target: { txid: TXID, isVideo: true } },
    ],
    [
      `bastyon://author?address=${ADDRESS}`,
      { kind: 'entity', target: { kind: 'profile', address: ADDRESS } },
    ],
    [
      `https://bastyon.com/collection?c=${TXID}`,
      { kind: 'entity', target: { kind: 'collection', txid: TXID } },
    ],
    [`https://bastyon.com/author?address=${ADDRESS}&ref=test`, { kind: 'external' }],
    ['https://example.org/?next=https://bastyon.com/post?s=' + TXID, { kind: 'external' }],
    ['ipfs://sample/file.txt', { kind: 'ipfs', file: { name: 'file.txt' } }],
    ['ipns://k51' + 'a'.repeat(55), { kind: 'ipns' }],
  ] as const)('classifies %s', (url, expected) => {
    expect(messageLinkPreview(url, true)).toMatchObject(expected)
  })

  it('recognizes only internal transaction links and preserves their original addresses', () => {
    for (const url of [
      'bastyon://i?stx=' + TXID.toUpperCase() + '&node=node.invalid:38081',
      'bastyon://transactionview?stx=' + TXID,
      'pocketnet://i?stx=' + TXID,
      'https://bastyon.com/explorer/tx/' + TXID,
      'https://pocketnet.app/i?stx=' + TXID,
    ]) {
      expect(messageLinkPreview(url, true)).toEqual({
        kind: 'transaction',
        txid: TXID,
        automatic: true,
      })
      expect(messageLinkPreview(url, false)).toEqual({
        kind: 'transaction',
        txid: TXID,
        automatic: false,
      })
      expect(firstMessageLink('Check ' + url + '.')).toBe(url)
    }
    expect(messageLinkPreview('bastyon://i?stx=bad', true)).toBeNull()
    expect(messageLinkPreview('https://example.org/i?stx=' + TXID, true)?.kind).toBe('external')
    expect(
      messageLinkPreview('https://bastyon.com/post?s=' + TXID + '&stx=' + COMMENT, true)?.kind
    ).toBe('post')
  })

  it('accepts only valid HTTP(S) for external previews and honors the privacy restriction', () => {
    expect(messageLinkPreview('https://example.org', false)).toBeNull()
    for (const url of ['ftp://example.org', 'javascript:alert(1)', 'https://%']) {
      expect(messageLinkPreview(url, true)).toBeNull()
    }
  })
})
