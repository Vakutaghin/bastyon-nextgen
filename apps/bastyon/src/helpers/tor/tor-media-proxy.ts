/**
 * Картинки при включённом Tor на компьютере — через Tor, а не заглушкой.
 *
 * Окно приложения ходит в сеть само, мимо Tor, поэтому удалённые картинки
 * ему запрещены (CSP, tor-media-policy). Раньше вместо них были пустые места:
 * аватары — инициалы, картинки постов — по нажатию, превью видео — никак.
 * Теперь адрес картинки заменяется на свою схему `bastyon-tor` — её отдаёт
 * Rust, забрав картинку через Tor (src-tauri/src/tor/media.rs). Пока Tor не
 * готов, схема отвечает ошибкой: напрямую картинка не пойдёт.
 *
 * Компоненты, которые сами решают, что показать (аватар, TorImage), берут
 * адрес у `torMediaUrl`; остальные `<img>` и обложки `<video>` переписывает
 * наблюдатель за документом (`startTorMediaProxy`) — так их не нужно трогать
 * по одному. Сами ролики и фреймы по-прежнему не грузятся.
 */

export const TOR_MEDIA_SCHEME = 'bastyon-tor'

interface TauriInternals {
  convertFileSrc?: (path: string, protocol: string) => string
}

/** Удалённый адрес, который надо брать через Tor: http(s), не своё окно. */
export function isRemoteMediaUrl(url: string | null | undefined): url is string {
  if (!url || !/^https?:\/\//i.test(url)) return false
  try {
    const host = new URL(url).hostname
    return host !== 'localhost' && !host.endsWith('.localhost')
  } catch {
    return false
  }
}

/** Адрес картинки через Tor; не удалённый (data:, blob:, свои файлы) — как есть. */
export function torMediaUrl(url: string): string {
  if (!isRemoteMediaUrl(url)) return url
  const internals = (globalThis as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__
  if (internals?.convertFileSrc) return internals.convertFileSrc(url, TOR_MEDIA_SCHEME)
  const path = encodeURIComponent(url)
  return /Windows/i.test(globalThis.navigator?.userAgent ?? '')
    ? `http://${TOR_MEDIA_SCHEME}.localhost/${path}`
    : `${TOR_MEDIA_SCHEME}://localhost/${path}`
}

/** `srcset`: каждый адрес через Tor, дескрипторы (`2x`, `640w`) на месте. */
export function torMediaSrcset(srcset: string): string {
  // Не разделяем запятые внутри data: и URL с параметрами преобразования.
  return srcset.replace(
    /(^\s*|,\s*)(https?:\/\/[^\s,]+(?:,(?!\s|https?:\/\/)[^\s,]+)*)/gi,
    (_, space, url) => space + torMediaUrl(url)
  )
}

function rewrite(el: Element): void {
  if (el instanceof HTMLImageElement || el.matches('picture > source')) {
    if (el instanceof HTMLImageElement) {
      const src = el.getAttribute('src')
      if (isRemoteMediaUrl(src)) el.setAttribute('src', torMediaUrl(src))
    }
    const srcset = el.getAttribute('srcset')
    if (srcset) {
      const next = torMediaSrcset(srcset)
      if (next !== srcset) el.setAttribute('srcset', next)
    }
  } else if (el instanceof HTMLVideoElement) {
    const poster = el.getAttribute('poster')
    if (isRemoteMediaUrl(poster)) el.setAttribute('poster', torMediaUrl(poster))
  }
}

function rewriteTree(root: Element): void {
  rewrite(root)
  root.querySelectorAll('img, video, picture > source').forEach(rewrite)
}

let stop: (() => void) | null = null

/**
 * Переписывает удалённые адреса `<img>` и обложек `<video>` на схему Tor —
 * уже стоящие в документе и все новые. Повторный вызов ничего не добавляет.
 * Наблюдатель срабатывает до того, как окно начнёт грузить картинку
 * (микрозадача после вставки), поэтому прямого запроса не бывает — его бы и
 * так не пустил CSP.
 */
export function startTorMediaProxy(doc: Document | undefined = globalDocument()): () => void {
  if (stop) return stop
  if (!doc?.documentElement || typeof MutationObserver === 'undefined') return () => {}
  rewriteTree(doc.documentElement)
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') {
        rewrite(record.target as Element)
      } else {
        record.addedNodes.forEach((node) => {
          if (node.nodeType === 1) rewriteTree(node as Element)
        })
      }
    }
  })
  observer.observe(doc.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['src', 'srcset', 'poster'],
  })
  stop = () => {
    observer.disconnect()
    stop = null
  }
  return stop
}

type Media = HTMLImageElement | HTMLVideoElement

function candidates(el: Media, android: boolean) {
  const attrs: [Element, string, string][] = []
  function add(node: Element, attr: string) {
    const value = node.getAttribute(attr)
    if (!value) return
    const remote = android
      ? (url: string) => isRemoteMediaUrl(url)
      : (url: string) =>
          /^(?:bastyon-tor:\/\/localhost|https?:\/\/bastyon-tor\.localhost)\//i.test(url)
    if (
      attr === 'srcset'
        ? value.split(/,\s*/).some((x) => remote(x.trim().split(/\s+/)[0] ?? ''))
        : remote(value)
    )
      attrs.push([node, attr, value])
  }
  if (el instanceof HTMLVideoElement) add(el, 'poster')
  else {
    add(el, 'src')
    add(el, 'srcset')
    if (el.parentElement?.localName === 'picture')
      el.parentElement.querySelectorAll('source').forEach((source) => add(source, 'srcset'))
  }
  return attrs
}

// Не даем @error удалить элемент раньше Ready. Окончательный отказ обрабатывает компонент.
export function preserveTorImages(doc: Document, waiting: () => boolean) {
  const hold = (event: Event) => {
    const img = event.target
    if (
      img instanceof HTMLImageElement &&
      waiting() &&
      (candidates(img, false).length || candidates(img, true).length)
    )
      event.stopImmediatePropagation()
  }
  doc.addEventListener('error', hold, true)
  return () => doc.removeEventListener('error', hold, true)
}

/** Один повтор на маршрут. Не меняем src видео и не трогаем уже загруженные фото. */
export function retryTorMedia(doc: Document | undefined = globalDocument(), android = false) {
  const queue = new Set<Media>()
  const active = new Set<() => void>()
  let stopped = false
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          if (stopped) return
          for (const entry of entries) {
            const el = entry.target as Media
            if (entry.isIntersecting) queue.add(el)
            else queue.delete(el)
          }
          pump()
        })

  function pump() {
    while (!stopped && queue.size && active.size < 4) {
      const el = queue.values().next().value!
      queue.delete(el)
      observer?.unobserve(el)
      if (!el.isConnected || (el instanceof HTMLImageElement && el.naturalWidth > 0)) continue
      const attrs = candidates(el, android)
      if (!attrs.length) continue
      // У poster нет события load. Сначала загружаем как картинку, затем обновляем атрибут.
      const poster = el instanceof HTMLVideoElement
      const img = poster ? new Image() : el
      const finish = () => {
        clearTimeout(timer)
        img.removeEventListener('load', loaded)
        img.removeEventListener('error', finish)
        active.delete(finish)
        pump()
      }
      const loaded = () => {
        const url = attrs[0]![2]
        if (poster && !stopped && el.isConnected && el.getAttribute('poster') === url) {
          el.removeAttribute('poster')
          el.setAttribute('poster', url)
        }
        finish()
      }
      active.add(finish)
      const timer = setTimeout(finish, 30000)
      img.addEventListener('load', loaded)
      img.addEventListener('error', finish)
      if (poster) img.src = attrs[0]![2]
      else {
        for (const [node, attr] of attrs) node.removeAttribute(attr)
        for (const [node, attr, value] of attrs) node.setAttribute(attr, value)
      }
    }
  }

  doc?.querySelectorAll<Media>('img, video[poster]').forEach((el) => {
    if (el instanceof HTMLImageElement && el.naturalWidth > 0) return
    if (!candidates(el, android).length) return
    if (observer) observer.observe(el)
    else queue.add(el)
  })
  pump()
  return () => {
    stopped = true
    observer?.disconnect()
    queue.clear()
    for (const finish of active) finish()
  }
}

function globalDocument(): Document | undefined {
  return typeof document === 'undefined' ? undefined : document
}
