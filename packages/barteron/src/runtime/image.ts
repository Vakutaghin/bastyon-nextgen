import { imageResource } from '../api/resources'
import type { ObjectDirective } from 'vue'
import { embedded, localTransport, marketFetch } from './context'

// Multiple cards and gallery thumbnails can share a request. Revoke the blob
// and abort an unfinished read as soon as its last element leaves the page.
interface ImageRead {
  controller: AbortController
  users: number
  result: Promise<string>
  blob?: string
}
const pools = new WeakMap<typeof fetch, Map<string, ImageRead>>()
const releases = new WeakMap<HTMLElement, () => void>()

export function releaseImage(el: HTMLElement) {
  releases.get(el)?.()
  releases.delete(el)
}

// The original Pocketnet image service returns JPEG files as octet-stream.
// Only recover a known raster format. Keep active content out of blob URLs.
async function raster(body: Blob): Promise<Blob> {
  if (/^image\/(png|jpeg|webp|gif|avif|bmp)$/i.test(body.type)) return body
  if (!body.type || body.type === 'application/octet-stream') {
    const bytes = new Uint8Array(await body.slice(0, 8).arrayBuffer())
    const matches = (prefix: number[]) => prefix.every((b, i) => bytes[i] === b)
    if (matches([255, 216, 255])) return body.slice(0, body.size, 'image/jpeg')
    if (matches([137, 80, 78, 71, 13, 10, 26, 10])) return body.slice(0, body.size, 'image/png')
  }
  throw new Error('image_unavailable')
}

export function showImage(el: HTMLImageElement, src: string, fetcher: typeof fetch) {
  const pool = pools.get(fetcher) ?? new Map<string, ImageRead>()
  pools.set(fetcher, pool)
  let active = true
  let entry: ImageRead | undefined
  let observer: IntersectionObserver | undefined
  releases.set(el, () => {
    active = false
    observer?.disconnect()
    if (entry && --entry.users === 0) {
      pool.delete(src)
      entry.controller.abort()
      if (entry.blob) URL.revokeObjectURL(entry.blob)
    }
  })
  function start() {
    if (!active || entry) return
    observer?.disconnect()
    entry = pool.get(src)
    if (!entry) {
      const controller = new AbortController()
      const result = fetcher(src, { signal: controller.signal }).then(async (response) => {
        if (!response.ok) throw new Error('image_unavailable')
        const body = await raster(await response.blob())
        if (controller.signal.aborted) throw new Error('image_unavailable')
        item.blob = URL.createObjectURL(body)
        return item.blob
      })
      const item: ImageRead = { controller, result, users: 0 }
      entry = item
      pool.set(src, item)
    }
    entry.users++
    void entry.result.then(
      (url) => {
        if (active) el.src = url
      },
      () => {
        if (active) el.dispatchEvent(new Event('error'))
      }
    )
  }
  if (el.loading === 'lazy' && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) start()
      },
      { rootMargin: '300px' }
    )
    observer.observe(el)
  } else start()
}

function render(el: HTMLImageElement, src?: string | null) {
  releaseImage(el)
  el.removeAttribute('src')
  if (!src) return
  // Web SDK and mock have their own image rewriting. Local previews do not
  // need a network round trip. Never fall back to the original URL on failure.
  if (
    (!embedded.fetch && !localTransport.standalone && !localTransport.tunnel) ||
    /^(blob:|data:image\/(png|jpeg|webp|gif|avif);base64,)/i.test(src)
  ) {
    el.src = src
    return
  }
  try {
    if (imageResource(new URL(src))) return showImage(el, src, marketFetch())
  } catch {
    // An invalid remote image has the same placeholder as an unavailable one.
  }
  el.dispatchEvent(new Event('error'))
}

export const vMarketSrc: ObjectDirective<HTMLImageElement, string | null | undefined> = {
  mounted: (el, { value }) => render(el, value),
  updated(el, { value, oldValue }) {
    if (value !== oldValue) render(el, value)
  },
  beforeUnmount: releaseImage,
}
