// @vitest-environment node
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { sha256 } from '@noble/hashes/sha2'
import { toHex } from '../bytes'
import { install, restore } from './install'
import { removeRegion } from './storage'
const original = new Uint8Array(readFileSync(join(__dirname, 'world.pmtiles')))
const checksum = readFileSync(join(__dirname, 'world.sha256'), 'utf8').trim()
const decode = async (tile: Uint8Array) => {
  expect([...tile.subarray(0, 4)]).toEqual([137, 80, 78, 71])
}
const signal = new AbortController().signal
it('installs, verifies every read, updates and deletes one profile independently', async () => {
  const region = await install('a', original.buffer, checksum, signal, decode)
  expect(region.header.numAddressedTiles).toBe(21)
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 4; y++) expect(region.tile(2, x, y)?.[0]).toBe(137)
  expect(await restore('b', signal)).toBeUndefined()
  const update = original.slice()
  update[118] = 1
  const digest = toHex(sha256(update))
  await expect(install('a', update.buffer, checksum, signal, decode)).rejects.toThrow()
  const broken = original.slice(0, -20)
  await expect(install('a', broken.buffer, toHex(sha256(broken)), signal, decode)).rejects.toThrow()
  const abort = new AbortController()
  await expect(
    install('a', update.buffer, digest, signal, async () => {
      throw new Error('corrupt PNG')
    })
  ).rejects.toThrow('corrupt PNG')
  const pending = install('a', update.buffer, digest, abort.signal, async () => abort.abort())
  await expect(pending).rejects.toThrow()
  expect((await restore('a', signal))?.digest).toBe(checksum)
  await install('b', original.buffer, checksum, signal, decode)
  await install('a', update.buffer, digest, signal, decode)
  expect((await restore('a', signal))?.header.centerZoom).toBe(1)
  await removeRegion('a')
  expect(await restore('a', signal)).toBeUndefined()
  expect((await restore('b', signal))?.digest).toBe(checksum)
  await removeRegion('b')
})
