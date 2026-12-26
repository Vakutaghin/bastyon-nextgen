import {
  bytesToHeader,
  Compression,
  findTile,
  readVarint,
  TileType,
  zxyToTileId,
  type Entry,
} from 'pmtiles'
import { sha256 } from '@noble/hashes/sha2'
import { toHex } from '../bytes'

export const MAX_BYTES = 64 * 1024 * 1024
const MAX_ENTRIES = 65536

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Invalid local map')
}

// Do not hand a URL or metadata HTML to a map renderer. Only decode local
// PNGs. Bound decompression and check all directory ranges before replacing
// an installed archive.
async function unpack(data: ArrayBuffer, compression: Compression, signal: AbortSignal) {
  if (compression === Compression.None) return new Uint8Array(data)
  check(compression === Compression.Gzip)
  // WebKit routes Blob streams through its network process even offline.
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(new Uint8Array(data))
      controller.close()
    },
  }).pipeThrough(new DecompressionStream('gzip'))
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      check(size <= 1024 * 1024)
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  const result = new Uint8Array(size)
  let i = 0
  for (const chunk of chunks) {
    result.set(chunk, i)
    i += chunk.length
  }
  return result
}

function directory(buf: Uint8Array): Entry[] {
  const cursor = { buf, pos: 0 }
  const next = () => {
    const n = readVarint(cursor)
    check(cursor.pos <= buf.length && Number.isSafeInteger(n) && n >= 0)
    return n
  }
  const count = next()
  check(count > 0 && count <= MAX_ENTRIES && count * 4 < buf.length)
  let id = 0
  const entries = Array.from({ length: count }, () => ({
    tileId: (id += next()),
    length: 0,
    runLength: 0,
    offset: 0,
  }))
  for (const e of entries) e.runLength = next()
  for (const e of entries) e.length = next()
  let end = -1
  for (const e of entries) {
    const n = next()
    e.offset = n === 0 ? end : n - 1
    check(e.offset >= 0 && e.length > 0)
    end = e.offset + e.length
  }
  check(cursor.pos === buf.length)
  return entries
}

export async function openRegion(data: ArrayBuffer, digest: string, signal: AbortSignal) {
  check(data.byteLength <= MAX_BYTES && data.byteLength >= 127 && /^[0-9a-f]{64}$/i.test(digest))
  const hash = sha256.create()
  for (let offset = 0; offset < data.byteLength; offset += 1048576) {
    signal.throwIfAborted()
    hash.update(new Uint8Array(data, offset, Math.min(data.byteLength - offset, 1048576)))
    if (offset % 4194304 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  check(toHex(hash.digest()) === digest.toLowerCase())
  const h = bytesToHeader(data)
  check(
    new TextDecoder().decode(data.slice(0, 7)) === 'PMTiles' &&
      h.specVersion === 3 &&
      h.tileType === TileType.Png &&
      h.tileCompression === Compression.None &&
      h.minZoom <= h.maxZoom &&
      h.maxZoom <= 20 &&
      h.numTileEntries <= MAX_ENTRIES &&
      Math.abs(h.centerLat) <= 90 &&
      Math.abs(h.centerLon) <= 180 &&
      h.tileDataOffset >= 127 &&
      h.tileDataOffset + (h.tileDataLength ?? 0) <= data.byteLength
  )
  async function section(start: number, length: number) {
    check(start >= 127 && length > 0 && length <= 1048576 && start + length <= data.byteLength)
    return unpack(data.slice(start, start + length), h.internalCompression, signal)
  }
  const meta = JSON.parse(
    new TextDecoder().decode(await section(h.jsonMetadataOffset, h.jsonMetadataLength))
  )
  const attribution = typeof meta?.attribution === 'string' ? meta.attribution.slice(0, 1024) : ''
  const root = directory(await section(h.rootDirectoryOffset, h.rootDirectoryLength))
  const tiles: Entry[] = []
  let count = 0
  const view = new DataView(data)
  let end = zxyToTileId(h.minZoom, 0, 0)
  const limit = zxyToTileId(h.maxZoom + 1, 0, 0)
  function add(e: Entry) {
    const p = h.tileDataOffset + e.offset
    check(
      e.tileId >= end &&
        e.tileId + e.runLength <= limit &&
        e.runLength > 0 &&
        e.offset + e.length <= (h.tileDataLength ?? 0) &&
        e.length >= 45 &&
        e.length <= 2097152 &&
        view.getUint32(p) === 0x89504e47 &&
        view.getUint32(p + 4) === 0x0d0a1a0a &&
        view.getUint32(p + 12) === 0x49484452 &&
        [256, 512].includes(view.getUint32(p + 16)) &&
        view.getUint32(p + 16) === view.getUint32(p + 20) &&
        view.getUint32(p + e.length - 8) === 0x49454e44
    )
    tiles.push(e)
    count += e.runLength
    end = e.tileId + e.runLength
  }
  let leaves = 0
  for (const entry of root) {
    signal.throwIfAborted()
    if (entry.runLength) add(entry)
    else {
      check(++leaves <= 256 && entry.offset + entry.length <= (h.leafDirectoryLength ?? 0))
      const leaf = directory(await section(h.leafDirectoryOffset + entry.offset, entry.length))
      check(leaf[0]!.tileId === entry.tileId && tiles.length + leaf.length <= MAX_ENTRIES)
      for (const e of leaf) add(e)
    }
  }
  check(tiles.length === h.numTileEntries && count === h.numAddressedTiles && count > 0)
  signal.throwIfAborted()
  function png(e: Entry) {
    const start = h.tileDataOffset + e.offset
    return new Uint8Array(data, start, e.length)
  }
  return {
    // Verify decodability once, before commit. A damaged tile deep in the
    // archive must not replace a usable region even with a matching digest.
    async verifyImages(
      signal: AbortSignal,
      decode: (tile: Uint8Array<ArrayBuffer>) => Promise<void>
    ) {
      const seen = new Map<number, number>()
      let batch: Promise<void>[] = []
      for (const e of tiles) {
        signal.throwIfAborted()
        if (seen.has(e.offset)) {
          check(seen.get(e.offset) === e.length)
          continue
        }
        seen.set(e.offset, e.length)
        batch.push(decode(png(e)))
        if (batch.length === 4) {
          await Promise.all(batch)
          batch = []
        }
      }
      await Promise.all(batch)
      signal.throwIfAborted()
    },
    header: h,
    attribution,
    digest,
    size: data.byteLength,
    tile(z: number, x: number, y: number) {
      const e = findTile(tiles, zxyToTileId(z, x, y))
      if (!e) return
      return png(e)
    },
  }
}
export type Region = Awaited<ReturnType<typeof openRegion>>
