import { ref, onScopeDispose } from 'vue'
import { fromBase64 } from '@/mesh/bytes'
import {
  parseMicron,
  resolveMicronUrl,
  micronRequestData,
  type MicronLine,
  type MicronForm,
} from '@/mesh/reticulum/micron'
import { nomadRequest } from '@/mesh/reticulum/rns-api'
import type { Visit } from './nomad-library'

// Inspect encoded dimensions before giving the browser an image. No SVG,
// external URLs or animated canvases.
export function inlineImage(data: string) {
  if (data.length > 2800000) return
  const bytes = fromBase64(data)
  if (bytes.length < 30) return
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  let mime = '',
    w = 0,
    h = 0
  if (v.getUint32(0) === 0x89504e47 && v.getUint32(12) === 0x49484452) {
    w = v.getUint32(16)
    h = v.getUint32(20)
    mime = 'png'
    for (let i = 8; i + 12 <= bytes.length; i += v.getUint32(i) + 12) {
      if (v.getUint32(i + 4) === 0x6163544c) return
    }
  } else if (v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
    mime = 'webp'
    const chunk = v.getUint32(12)
    if (chunk === 0x56503820) {
      w = v.getUint16(26, true) & 16383
      h = v.getUint16(28, true) & 16383
    }
    if (chunk === 0x5650384c) {
      const n = v.getUint32(21, true)
      w = (n & 16383) + 1
      h = ((n >>> 14) & 16383) + 1
    }
    if (chunk === 0x56503858 && !(v.getUint8(20) & 2)) {
      w = (v.getUint32(24, true) & 0xffffff) + 1
      h = (v.getUint32(26, true) >>> 8) + 1
    }
  } else if (v.getUint16(0) === 0xffd8) {
    mime = 'jpeg'
    for (let i = 2; i + 9 < bytes.length && bytes[i] === 255; i += 2 + v.getUint16(i + 2)) {
      if ([192, 193, 194].includes(bytes[i + 1]!)) {
        h = v.getUint16(i + 5)
        w = v.getUint16(i + 7)
        break
      }
    }
  }
  if (w && h && w <= 4096 && h <= 4096 && w * h <= 4000000)
    return `data:image/${mime};base64,${data}`
}

type Embed = Extract<MicronLine, { kind: 'partial' | 'image' }>
export function useEmbeds(
  owner: () => string | null,
  allowed: (node: string) => boolean,
  form: () => MicronForm
) {
  const images = ref<Record<string, string>>({})
  const partials = ref<Record<string, MicronLine[]>>({})
  const failed = ref<string[]>([])
  let generation = 0,
    used = 0
  const waiting = new Set<string>()
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const recent: number[] = []
  function reset() {
    generation++
    used = 0
    for (const timer of timers.values()) clearTimeout(timer)
    timers.clear()
    waiting.clear()
    images.value = {}
    partials.value = {}
    failed.value = []
  }
  onScopeDispose(reset)
  async function fetchPart(v: Visit, part: Embed, manual = false, level = 0) {
    const target = resolveMicronUrl(part.url, v.node)
    if (
      target?.kind !== 'page' ||
      target.node !== v.node ||
      level > 2 ||
      waiting.has(part.url) ||
      !owner()
    )
      return
    const media = part.kind === 'image'
    if (!target.path.startsWith(media ? '/media/' : '/page/')) return
    const key = part.url
    const mine = generation
    if (!manual && !media && part.fields.some((f) => !f.includes('='))) return
    while (recent.length && recent[0]! < Date.now() - 60000) recent.shift()
    if (recent.length >= 16 || waiting.size >= 4 || used >= 4_000_000) {
      failed.value.push(key)
      return
    }
    recent.push(Date.now())
    waiting.add(key)
    clearTimeout(timers.get(key))
    try {
      const result = await nomadRequest<{ image: string; content: string; binary: boolean }>(
        owner()!,
        media ? 'media' : 'page',
        {
          node: v.node,
          path: target.path,
          identify: allowed(v.node),
          data: media ? {} : micronRequestData(part.fields, form()),
        }
      )
      if (generation !== mine) return
      failed.value = failed.value.filter((s) => s !== key)
      const value = media ? result.image : result.content
      used += value.length
      if (used > 6000000 || result.binary) throw Error()
      if (media) {
        const src = inlineImage(value)
        if (!src) throw Error()
        images.value[key] = src
      } else {
        const parsed = parseMicron(value).slice(0, 500)
        partials.value[key] = parsed
        if (level < 2)
          for (const item of parsed) {
            if ((item.kind === 'partial' || item.kind === 'image') && item.url !== key)
              void fetchPart(v, item, false, level + 1)
          }
        if (part.seconds && !manual)
          timers.set(
            key,
            setTimeout(() => void fetchPart(v, part, false, level), part.seconds * 1000)
          )
      }
    } catch {
      if (mine === generation) failed.value.push(key)
    } finally {
      if (mine === generation) waiting.delete(key)
    }
  }
  return { images, partials, failed, fetchPart, reset }
}
