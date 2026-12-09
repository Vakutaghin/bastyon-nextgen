import { parseBasytonLink } from '@/b-components/messenger/lib/bastyon-link'
import { resolveDeepLink } from '@/helpers/common/deep-link'
import { safeDecode } from '@/helpers/content/safe-decode'
import type { SearchPost } from '@/types/rpc-responses/search-posts'

export function searchPostLink(post: Pick<SearchPost, 'c' | 'm' | 'u'>) {
  const caption = safeDecode(post.c).trim()
  const message = safeDecode(post.m).trim()
  if (caption && message && caption !== message) return null
  const text = caption || message || safeDecode(post.u).trim()
  if (
    !/^(?:(?:https?|bastyon|pocketnet|web\+bastyon|ipfs|ipns|peertube):\/\/|www\.)[^\s<>"']+$/i.test(
      text
    )
  )
    return null

  try {
    const url = new URL(/^www\./i.test(text) ? 'https://' + text : text)
    const route = resolveDeepLink(url.href)
    const txid =
      parseBasytonLink(url.href)?.txid ?? route?.match(/^\/post\/([a-f0-9]{64})(?:\?|$)/i)?.[1]
    if (txid) return { txid, source: txid.slice(0, 8) + '...' + txid.slice(-6), bastyon: true }
    const bastyon = !!route || ['bastyon:', 'pocketnet:', 'web+bastyon:'].includes(url.protocol)
    const source = bastyon
      ? (route || url.hostname).replace(/^\//, '')
      : url.host + url.pathname.replace(/\/$/, '')
    return {
      txid: null,
      source: source.length > 48 ? source.slice(0, 32) + '...' + source.slice(-8) : source,
      bastyon,
    }
  } catch {
    return null
  }
}
