import { beforeEach, describe, expect, it, vi } from 'vitest'
const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/helpers/api/request', () => ({ getByPRCWithAuth: rpc }))
import { fetchPostByTxid } from './use-post-by-txid'

const txid = 'a'.repeat(64)
const original = 'b'.repeat(64)
const raw = { txid, address: 'PTestOriginal', type: 'share', m: 'Запись' }
beforeEach(() => rpc.mockReset())

describe('Публикация по ссылке', () => {
  it('битый адрес не вызывает RPC', async () => {
    expect(await fetchPostByTxid('bad')).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })
  it.each([
    [{ data: [raw] }],
    [{ contents: [raw] }],
    [{ data: { contents: [raw] } }],
    [{ result: [raw] }],
  ])('читает ответ ноды %j', async (result) => {
    rpc.mockResolvedValueOnce(result)
    expect((await fetchPostByTxid(txid))?.post?.content).toBe('Запись')
  })
  it('различает пустой результат, явное удаление и недоступность ноды', async () => {
    rpc
      .mockResolvedValueOnce([null])
      .mockResolvedValueOnce([{ ...raw, type: 'contentDelete' }])
      .mockRejectedValueOnce(new Error('offline'))
    expect(await fetchPostByTxid(txid)).toBeNull()
    expect(await fetchPostByTxid(txid)).toEqual({ deleted: true, post: null })
    await expect(fetchPostByTxid(txid)).rejects.toThrow('offline')
  })
  it('проверяет видимость репоста и автора оригинала', async () => {
    rpc
      .mockResolvedValueOnce([{ ...raw, repost: original, s: { f: '2' } }])
      .mockResolvedValueOnce([{ ...raw, txid: original, address: 'PTestWriter', s: { f: '3' } }])
    const result = await fetchPostByTxid(txid)
    expect(rpc.mock.calls[1]?.[0].parameters).toEqual([[original]])
    expect(result?.post).toMatchObject({
      txid,
      settings: { f: '2' },
      repostVisibility: '3',
      repostAuthor: { address: 'PTestWriter' },
    })
  })
  it('не показывает подпись репоста вместо удаленного или отсутствующего оригинала', async () => {
    const repost = { ...raw, repost: original }
    rpc
      .mockResolvedValueOnce([repost])
      .mockResolvedValueOnce([null])
      .mockResolvedValueOnce([repost])
      .mockResolvedValueOnce([{ ...raw, txid: original, deleted: true }])
    expect(await fetchPostByTxid(txid)).toBeNull()
    expect(await fetchPostByTxid(txid)).toEqual({ deleted: true, post: null })
  })
})
