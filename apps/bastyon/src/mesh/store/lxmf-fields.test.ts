import { SELF, BOB } from './reticulum-fixture'
import { it, expect } from 'vitest'
import type { RnsEvent } from '../reticulum/rns-api'
import { useMeshChatStore } from './mesh-chat-store'
import { lxmfContent, lxmfReply, quotePreview, writeRelation } from '../relations'
import { db } from '@/db/database'

const hash = '1'.repeat(64)
const packet = (
  id: number,
  content: string,
  fields?: Extract<RnsEvent, { kind: 'message' }>['fields']
) => ({
  kind: 'message' as const,
  id: String(id).repeat(64),
  from: BOB,
  title: '',
  content,
  timestamp: 1790000000 + id,
  signed: true,
  method: 'direct',
  fields,
})
it('retains legacy history and links standard replies, comments and continuations within one conversation', async () => {
  const chat = useMeshChatStore()
  await chat.receiveLxmf(packet(1, 'Привет'), SELF, 'Bob')
  const id = chat.dialogs[0]!.id
  await chat.openDialog(id)
  const old = writeRelation({ kind: 'reply', target: hash })
  await chat.receiveLxmf({ ...packet(2, 'Legacy'), custom: old }, SELF, 'Bob')
  await chat.receiveLxmf(
    {
      ...packet(3, '**Ответ**', { replyTo: hash, quote: 'подмена', renderer: 2 }),
      custom: writeRelation({ kind: 'reaction', target: hash }),
    },
    SELF,
    'Bob'
  )
  await chat.receiveLxmf(packet(4, '', { reactionTo: hash, reaction: '👍' }), SELF, 'Bob')
  await chat.receiveLxmf(packet(5, 'Комментарий', { commentFor: hash }), SELF, 'Bob')
  await chat.receiveLxmf(packet(6, 'Продолжение', { continuationOf: hash }), SELF, 'Bob')
  await chat.receiveLxmf(
    packet(7, 'Ответ', { replyTo: 'f'.repeat(64), quote: 'Цитата\nбез автора' }),
    SELF,
    'Bob'
  )
  const saved = await db.meshMessages.toArray()
  expect(saved.find((m) => m.text === '**Ответ**')).toMatchObject({
    lxmfRenderer: 2,
    lxmfRelation: { kind: 'reply', target: hash },
  })
  chat.reset()
  await chat.ensureLoaded()
  await chat.openDialog(id)
  const list = chat.messengerMessages(id)
  expect(list.map((m) => m.text)).toEqual([
    'Привет',
    'Legacy',
    '**Ответ**',
    'Комментарий',
    'Продолжение',
    '> Цитата без автора\nОтвет',
  ])
  expect(list[0]!.reactions).toEqual([{ key: '👍', count: 1 }])
  for (const m of list.slice(1, 5)) expect(m.replyTo?.id).toBe(list[0]!.id)
  expect(list[list.length - 1]?.replyTo).toBeUndefined()
})
it('never hides text or files behind reaction metadata and ignores malformed targets', () => {
  const reaction = { reactionTo: hash, reaction: '+' }
  for (const m of [
    packet(2, 'важно', reaction),
    {
      ...packet(3, '+', reaction),
      attachments: [{ kind: 'file' as const, name: 'f', mime: 'text/plain', data: 'Zg==' }],
    },
    packet(4, 'фото', { replyTo: 'ab' }),
  ]) {
    expect(lxmfContent(m).relation).toBeUndefined()
  }
  expect(lxmfContent(packet(5, '', reaction))).toEqual({
    content: '+',
    relation: { kind: 'reaction', target: hash },
  })
})
it('limits outgoing quote to a UTF-8 excerpt and rejects unverified originals', async () => {
  const chat = useMeshChatStore()
  const text = 'Я'.repeat(47) + '💬тест'
  await chat.receiveLxmf(packet(1, text), SELF, 'Bob')
  const m = (await db.meshMessages.toArray())[0]!
  expect(quotePreview(text)).toBe('Я'.repeat(47) + '...')
  expect(lxmfReply(m)).toEqual({ kind: 'reply', target: hash, quote: quotePreview(text) })
  expect(lxmfReply({ ...m, lxmfSignature: 'unknown' })).toBeUndefined()
})
