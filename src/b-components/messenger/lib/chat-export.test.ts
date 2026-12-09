import { describe, it, expect, vi } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { exportChats, type ExportKind } from './chat-export'
import { prepareChatShare } from './share-messages'
import type { Message, Dialog } from '../types'
import type { SaveSink } from '@/helpers/ipfs/ipfs-save-sinks'

const msg = (timestamp: number, type: Message['type'], text: string): Message => ({
  timestamp,
  type,
  text,
  id: String(timestamp),
  senderId: 'alice',
  chatId: 'room',
  read: true,
  status: 'sent',
})
const list = [
  msg(0, 'text', 'older'),
  msg(1, 'text', 'hello'),
  msg(2, 'image', 'photo'),
  msg(3, 'audio', 'voice'),
  { ...msg(4, 'text', 'removed'), deleted: { by: 'alice', at: 5 } },
  msg(5, 'text', 'later'),
]
async function archive(kind: ExportKind) {
  const parts: Uint8Array<ArrayBuffer>[] = []
  const file = vi.fn(async (m: Message) => {
    if (m.type === 'audio') throw new Error('offline')
    return new File(['image bytes'], '../photo.jpg')
  })
  const missing = await exportChats({
    dialogs: [{ id: 'room', partner: { name: 'Room' } } as Dialog],
    kind,
    since: 1,
    until: 5,
    history: async () => list,
    file,
    sender: (m) => m.senderId,
    check: () => {},
    progress: () => {},
    unavailable: 'unavailable',
    sink: {
      maxBytes: 100000,
      write: async (bytes: Uint8Array) => {
        parts.push(new Uint8Array(bytes))
      },
    } as SaveSink,
  })
  const files = unzipSync(new Uint8Array(await new Blob(parts).arrayBuffer()))
  return { file, missing, files, md: strFromU8(files['chat-1/messages.md']!) }
}
describe('chat export', () => {
  it('links the transcript and original media and reports missing attachments', async () => {
    const { files, md, missing } = await archive('all')
    expect(strFromU8(files['index.md']!)).toContain('(chat-1/messages.md)')
    expect(strFromU8(files['chat-1/media/2.jpg']!)).toBe('image bytes')
    expect(md).toContain('(media/2.jpg)')
    expect(md).toContain('unavailable')
    expect(md).not.toMatch(/removed|older|later/)
    expect(missing).toBe(1)
  })
  it('never fetches excluded attachments', async () => {
    const text = await archive('text')
    expect(text.file).not.toHaveBeenCalled()
    expect(text.md).toContain('hello')
    const image = await archive('image')
    expect(image.file).toHaveBeenCalledTimes(1)
    expect(image.md).not.toContain('hello')
    expect((await archive('audio')).missing).toBe(1)
  })
})
describe('chat sharing', () => {
  it('normalizes a post link but preserves a conversation', async () => {
    const link = 'bastyon://post?s=' + 'a'.repeat(64)
    const media = vi.fn()
    expect((await prepareChatShare([msg(0, 'text', link)], link, media)).link).toBe(
      link.replace('bastyon://', 'https://bastyon.com/')
    )
    expect((await prepareChatShare(list.slice(0, 2), 'Alice: hello', media)).link).toBe(
      'Alice: hello'
    )
    expect(media).not.toHaveBeenCalled()
  })
  it('prepares voice as a named file with its duration', async () => {
    const voice = { ...list[3]!, info: { mimetype: 'audio/ogg', duration: 2500 } }
    const target = await prepareChatShare([voice], '', async () => new Blob(['audio']))
    const part = target.files![0]!
    expect(part.file.name).toBe('audio.ogg')
    expect(await part.file.text()).toBe('audio')
    expect(part.duration).toBe(2.5)
  })
})
