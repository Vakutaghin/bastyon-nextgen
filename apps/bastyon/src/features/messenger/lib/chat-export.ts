import type { Dialog, Message } from '../types'
import type { SaveSink } from '@/helpers/ipfs/ipfs-save-sinks'
import { safeFileName } from '@/helpers/common/save-to-device'
import { ENCRYPTED_MESSAGE_PLACEHOLDER } from '../store/consts'

export type ExportKind = 'all' | 'text' | 'image' | 'audio'

export function isAttachment(m: Message): boolean {
  return ['image', 'audio', 'video', 'file'].includes(m.type || '')
}

export async function attachmentFile(
  m: Message,
  read: (m: Message) => Promise<Blob>
): Promise<File> {
  const blob = await read(m)
  const type = m.info?.mimetype || blob.type
  const name = safeFileName(
    typeof m.info?.name === 'string' ? m.info.name : '',
    type,
    m.type || 'file'
  )
  return new File([blob], name, { type })
}

// Indented code preserves multiline chat text without executing embedded Markdown/HTML.
const literal = (s: string) =>
  s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => '    ' + line)
    .join('\n')

export async function exportChats(opts: {
  dialogs: Dialog[]
  kind: ExportKind
  since: number
  until: number
  sink: SaveSink
  history: (dialog: Dialog) => Promise<Message[]>
  file: (message: Message) => Promise<File>
  sender: (message: Message) => string
  check: () => void
  progress: (name: string) => void
  unavailable: string
}): Promise<number> {
  const { Zip, ZipPassThrough, strToU8 } = await import('fflate')
  const chunks: Uint8Array[] = []
  let size = 0
  let entries = 0
  let missing = 0
  const zip = new Zip((err, bytes) => {
    if (err) throw err
    size += bytes.length
    if (size >= Math.min(opts.sink.maxBytes, 0xffffffff)) throw new Error('ZIP size limit')
    chunks.push(bytes)
  })
  async function flush() {
    for (const chunk of chunks.splice(0)) {
      opts.check()
      await opts.sink.write(chunk)
    }
  }
  async function entry(path: string, data: string | Blob) {
    if (++entries >= 65535) throw new Error('ZIP entry limit')
    const stream = new ZipPassThrough(path)
    zip.add(stream)
    if (typeof data === 'string') stream.push(strToU8(data), true)
    else {
      for (let i = 0; i < data.size; i += 1024 ** 2) {
        opts.check()
        stream.push(new Uint8Array(await data.slice(i, i + 1024 ** 2).arrayBuffer()))
        await flush()
      }
      stream.push(new Uint8Array(), true)
    }
    await flush()
  }
  const index: string[] = ['# Bastyon']
  for (const [i, dialog] of opts.dialogs.entries()) {
    opts.check()
    const name = dialog.partner.name || dialog.id
    opts.progress(name)
    const dir = 'chat-' + (i + 1)
    index.push(literal(name), `[${dir}](${dir}/messages.md)`)
    const lines = [literal(name), literal(dialog.id)]
    const list = (await opts.history(dialog))
      .filter((m) => !m.deleted && m.timestamp >= opts.since && m.timestamp < opts.until)
      .sort((a, b) => a.timestamp - b.timestamp)
    let count = 0
    for (const m of list) {
      opts.check()
      const media = isAttachment(m)
      if (opts.kind !== 'all' && !(opts.kind === 'text' && !media) && opts.kind !== m.type) continue
      count++
      const sender = opts.sender(m)
      lines.push(
        '## ' + new Date(m.timestamp).toISOString(),
        literal(sender === m.senderId ? sender : `${sender} (${m.senderId})`)
      )
      if (media) {
        let file: File
        try {
          file = await opts.file(m)
        } catch {
          lines.push(literal(opts.unavailable))
          missing++
          continue
        }
        // Numeric relative paths also keep Markdown links valid for arbitrary filenames.
        const ext = file.name.match(/\.[a-z0-9]{1,12}$/i)?.[0] || ''
        const path = `media/${count}${ext}`
        await entry(dir + '/' + path, file)
        lines.push(literal(file.name), `[${m.type}](${path})`)
      } else if (m.text === ENCRYPTED_MESSAGE_PLACEHOLDER) {
        missing++
        lines.push(literal(opts.unavailable))
      } else lines.push(literal(m.text))
    }
    await entry(dir + '/messages.md', lines.join('\n\n') + '\n')
  }
  await entry('index.md', index.join('\n\n') + '\n')
  zip.end()
  await flush()
  return missing
}
