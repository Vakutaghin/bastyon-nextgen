import { onScopeDispose, ref, watch } from 'vue'
import { createLinkRegex } from '@/helpers/common/text-formatter'
import { classifyContentLink } from '@/helpers/common/content-link'
import { copyText } from '@/helpers/common/clipboard'
export function splitLinks(text: string) {
  const parts: { text: string; href?: string; external?: boolean }[] = []
  let pos = 0
  for (const match of text.matchAll(createLinkRegex())) {
    const start = match.index!
    if (start > pos) parts.push({ text: text.slice(pos, start) })
    const raw = match[0]
    const href = /^www\./i.test(raw) ? 'https://' + raw : raw
    const action = classifyContentLink(href, { isTauri: false, origin: location.origin })
    if (action.kind === 'router') parts.push({ text: raw, href: orbitPath(action.path) })
    else if (/^https?:\/\//i.test(href)) parts.push({ text: raw, href, external: true })
    else parts.push({ text: raw })
    pos = start + raw.length
  }
  if (pos < text.length) parts.push({ text: text.slice(pos) })
  return parts
}

export function orbitPath(path: string) {
  return /^\/(?:post\/[a-f0-9]{64}(?:[?#]|$)|[a-z0-9]{30,35}$)/i.test(path) ? '#' + path : path
}

export function useCopyLink(url: () => string) {
  const feedback = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  let serial = 0
  async function copy() {
    const request = ++serial
    const ok = await copyText(url())
    if (request !== serial) return
    clearTimeout(timer)
    feedback.value = ok ? 'postCard.linkCopied' : 'explorerShared.copyFailed'
    timer = setTimeout(() => {
      feedback.value = ''
    }, 2200)
  }
  function reset() {
    serial++
    clearTimeout(timer)
    feedback.value = ''
  }
  watch(url, reset)
  onScopeDispose(reset)
  return { feedback, copy }
}
