import { beforeEach, expect, it, vi } from 'vitest'
import { rnsStored, rnsSync } from './rns-api'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke }))

const receipt = 'ab'.repeat(32)
beforeEach(() => {
  invoke.mockReset()
})

it('uses only the receipt-aware Tauri entry points', async () => {
  await rnsSync(17)
  await rnsStored(receipt)
  expect(invoke.mock.calls).toEqual([
    ['rns_sync_confirmed', { request: 17 }],
    ['rns_stored', { receipt }],
  ])
})

it.each([
  'unknown_command: rns_sync_confirmed',
  'Command rns_sync_confirmed not found',
  'Command rns_sync_confirmed not allowed by ACL',
  'rns_sync_confirmed not allowed on window "main"',
  'mesh_module_outdated: protocol 0',
])('requires an update without retrying legacy sync on %s', async (error) => {
  invoke.mockRejectedValueOnce(error)
  await expect(rnsSync(17)).rejects.toMatchObject({ code: 'rns_update_required' })
  expect(invoke.mock.calls).toEqual([['rns_sync_confirmed', { request: 17 }]])
})

it('handles missing stored and preserves refusal and disconnect errors', async () => {
  invoke.mockRejectedValueOnce('unknown_command: rns_stored')
  await expect(rnsStored(receipt)).rejects.toMatchObject({ code: 'rns_update_required' })
  invoke.mockRejectedValueOnce('rns_sync_refused: 241')
  await expect(rnsSync(3)).rejects.toMatchObject({ code: 'rns_sync_refused' })
  invoke.mockRejectedValueOnce('mesh_module_stopped')
  await expect(rnsStored(receipt)).rejects.toMatchObject({ code: 'mesh_module_stopped' })
  expect(invoke).toHaveBeenCalledTimes(3)
})
