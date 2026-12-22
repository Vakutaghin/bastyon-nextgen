import { attachmentFile, isAttachment } from './chat-export'
import { resolveDeepLink } from '@/helpers/common/deep-link'
import { parseIpfsSecret } from '@/helpers/ipfs/ipfs-link'
import { chatLinks } from '@/helpers/common/share-origin'
import { parseBasytonLink, toBasytonHttpsUrl } from '@/helpers/common/bastyon-link'
import type { Message } from '../types'
import type { ShareToChatTarget } from '@/stores/share-to-chat-store'

export async function prepareChatShare(
  list: Message[],
  raw: string,
  read: (m: Message) => Promise<Blob>
): Promise<ShareToChatTarget> {
  const single = list.length === 1 && !/\s/.test(raw.trim()) ? raw.trim() : ''
  const post = parseBasytonLink(single)
  const route = single ? resolveDeepLink(single) : null
  const modernId = route?.match(/^\/post\/([a-f0-9]{64})$/i)?.[1]
  const url = post?.commentId
    ? chatLinks.comment(post.txid, { id: post.commentId, parentid: post.parentId })
    : post
      ? toBasytonHttpsUrl(post)
      : modernId
        ? chatLinks.post(modernId)
        : null
  const files: NonNullable<ShareToChatTarget['files']> = []
  for (const m of list.filter(isAttachment)) {
    files.push({
      file: await attachmentFile(m, read),
      kind: m.type!,
      duration: Number(m.info?.duration || 0) / 1000,
    })
  }
  return {
    link: url ?? raw,
    conversation: !url,
    secret: raw.split(/\s+/).some((word) => /^ipfs:\/\//i.test(word) && !!parseIpfsSecret(word)),
    files,
    title: files.length ? files.map((f) => f.file.name).join(', ') : undefined,
  }
}
