import { extractPlainTextFromContent } from '@/helpers/content/timecode-parser'
import type { AdaptedPost } from '@/types/adapted-post'

/** Текст поста: без разметки, но с абзацами. У статьи — блоки Editor.js, у обычного поста бывает HTML. */
export function postBodyText(post: Pick<AdaptedPost, 'content'>): string {
  return extractPlainTextFromContent(post.content)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|li|h\d)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
