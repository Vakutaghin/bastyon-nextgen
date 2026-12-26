// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { it, expect } from 'vitest'
import { rates, codecInfo, mimeOf } from './frames'
import { convert } from './library'

const library = new WebAssembly.Module(new Uint8Array(readFileSync('public/codec2/codec2.wasm')))
const samples = Int16Array.from({ length: 16000 }, (_, i) =>
  Math.round(10000 * Math.sin((i * 2 * Math.PI * 220) / 8000))
)
it.each(rates)('Codec2 %i: raw frames, mono PCM, limits and truncation', (rate) => {
  const mime = mimeOf(rate)
  const bytes = convert(library, rate, samples)
  expect(codecInfo(mime, bytes.length)?.duration).toBe(2000)
  expect(codecInfo(mime, bytes.length * 60)?.duration).toBe(120000)
  expect(codecInfo(mime, bytes.length * 61)).toBeNull()
  expect(() => convert(library, rate, bytes.slice(1))).toThrow()
  const wav = convert(library, rate, bytes)
  expect(wav.length).toBe(32044)
  expect(new DataView(wav.buffer).getUint32(24, true)).toBe(8000)
  expect(new Int16Array(wav.buffer, 44).some((v) => Math.abs(v) > 500)).toBe(true)
  const dir = process.env.MESH_CODEC2_LAB
  if (dir) {
    const peer = new Uint8Array(readFileSync(join(dir, rate + '.c2')))
    const decoded = convert(library, rate, peer)
    expect(decoded.length).toBe(wav.length)
    expect(new Int16Array(decoded.buffer, 44).some((v) => Math.abs(v) > 500)).toBe(true)
    writeFileSync(join(dir, rate + '.reply'), bytes)
  }
})
it('rejects unknown formats and empty or oversized audio', () => {
  expect(codecInfo('audio/x-codec2;rate=450', 8)).toBeNull()
  expect(() => convert(library, 700, new Uint8Array(0))).toThrow()
  expect(() => convert(library, 700, new Uint8Array(12004))).toThrow()
  expect(() => convert(library, 2400, new Int16Array(960001))).toThrow()
})
