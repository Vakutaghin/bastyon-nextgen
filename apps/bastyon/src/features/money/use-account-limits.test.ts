import { expect, it } from 'vitest'
import { limitSummary, ownLimits } from './use-account-limits'

it('selects only the active account in an array or single response', () => {
  const current = { address: 'demo', post_unspent: 3 }
  const other = { address: 'other', post_unspent: 7 }
  expect(ownLimits([other, current], 'demo')).toEqual(current)
  expect(ownLimits(current, 'demo')).toEqual(current)
  expect(ownLimits([other], 'demo')).toBeNull()
  expect(ownLimits(other, 'demo')).toBeNull()
  expect(ownLimits([current], '')).toBeNull()
  expect(ownLimits([{ post_unspent: 2 }], 'demo')).toEqual({ post_unspent: 2 })
})
it('keeps missing fields distinct from zero and uses moderation flags for reports', () => {
  const { rows, showCta } = limitSummary({
    balance: 1,
    mod_flag_unspent: '2',
    mod_flag_spent: 1,
    complain_spent: 50,
    post_spent: 2,
    video_unspent: -1,
    audio_unspent: 'invalid',
  })
  expect(rows).toHaveLength(8)
  expect(rows.find((r) => r.key === 'mod_flag')).toMatchObject({ unspent: 2, total: 3 })
  expect(rows.filter((r) => r.unspent === null)).toHaveLength(7)
  expect(showCta).toBe(false)
})

it.each([
  [{ trial: true }, 'statusTrial', true],
  [{ trial: false }, 'statusTop', false],
  [{ mode: 0 }, 'statusTrial', true],
  [{ mode: 1, trial: true }, 'statusTop', false],
  [{ mode: 2 }, 'statusPro', false],
  [{}, null, false],
])('uses the node mode for %o', (account, status, showCta) => {
  expect(limitSummary({ ...account, post_unspent: 0, post_spent: 2 })).toMatchObject({
    status,
    showCta,
  })
  expect(limitSummary({ ...account, post_unspent: 1, post_spent: 2 }).showCta).toBe(false)
  expect(limitSummary({ ...account, mod_flag_unspent: 0, mod_flag_spent: 30 }).showCta).toBe(false)
})
it('shows zero remaining and the actual new quota after losing full status', () => {
  const { rows, showCta } = limitSummary({ mode: 0, stream_spent: 7, stream_unspent: -2 })
  expect(rows.find((row) => row.key === 'stream')).toMatchObject({ total: 5, unspent: 0 })
  expect(showCta).toBe(true)
})
