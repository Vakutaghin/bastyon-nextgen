import { focusPhoto } from './gallery-trigger'
import { h, type VNodeChild } from 'vue'
import { editorjsToHtml } from '@/helpers/content/editorjs-parser'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { classifyContentLink } from '@/helpers/common/content-link'
import { orbitPath } from '../post/content-links'

interface ArticleOptions {
  blocked: boolean
  embed: boolean
  label: string
  show: (index: number) => void
}

// Разбираем очищенную разметку в инертном шаблоне. Не монтируем чужие
// атрибуты, классы или картинки до проверки политики загрузки медиа.
export function articleNodes(content: string, options: ArticleOptions) {
  const root = document.createElement('template')
  root.innerHTML = editorjsToHtml(content)
  const images: string[] = []
  function render(node: Node): VNodeChild {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent
    if (node.nodeType !== Node.ELEMENT_NODE) return null
    const el = node as Element
    const tag = el.localName
    if (tag === 'img') {
      const alt = el.getAttribute('alt') || ''
      const src = options.blocked ? null : safeHttpImageUrl(el.getAttribute('src'))
      if (!src) return alt
      const i = images.push(src) - 1
      return h(
        'button',
        {
          type: 'button',
          'data-testid': 'article-image',
          'aria-label': options.label,
          onClick: (event: MouseEvent) => {
            focusPhoto(event)
            options.show(i)
          },
        },
        [h('img', { src, alt, loading: 'lazy', referrerpolicy: 'no-referrer' })]
      )
    }
    const children = Array.from(el.childNodes, render)
    if (tag === 'a') {
      const raw = el.getAttribute('href')?.trim() || ''
      const action = classifyContentLink(raw, {
        origin: location.origin,
        isTauri: false,
        className: el.className,
      })
      let href = action.kind === 'router' ? action.path : raw
      const internal = /^\/(?![/\\])/.test(href)
      if (!internal && !/^https?:\/\//i.test(href)) return children
      if (internal && !options.embed) href = orbitPath(href)
      return h(
        'a',
        {
          href,
          target: internal ? (options.embed ? '_top' : undefined) : '_blank',
          rel: 'noopener noreferrer ugc',
          draggable: false,
        },
        children
      )
    }
    const cls = el.className.split(/\s+/).filter((c) => /^ce-[a-z_-]+$/.test(c))
    const body = h(tag, { class: cls }, children)
    return tag === 'table' ? h('div', { class: 'table-scroll' }, [body]) : body
  }
  return { images, nodes: Array.from(root.content.childNodes, render) }
}
