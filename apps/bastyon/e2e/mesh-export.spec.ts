import { test, expect } from '@playwright/test'
import { prepareDesign, signInTestUser } from './support/designs'
import { DATA } from './support/mock-mesh'

test('IndexedDB export, cancellation and pagination isolate accounts using the same radio', async ({
  page,
}) => {
  test.setTimeout(90000)
  const app = await prepareDesign(page, 'Classic', DATA)
  await app.visit('/', 60000)
  const profiles = ['First', 'Second', 'First']
  for (const [index, name] of profiles.entries()) {
    const address = 'P' + name + 'TestProfileXXXXXXXXXXXXXXXX'
    await signInTestUser(page, { name, address, reputation: 0 })
    const result = await page.evaluate(
      async ({ address, index }) => {
        const path = '/src/mesh/store/mesh-chat-store.ts'
        const database = '/src/db/database.ts'
        const chat = (await import(path)).useMeshChatStore()
        const { db } = await import(database)
        const id = await chat.ensureMeshtasticDirectDialog(11, { num: 22, name: 'Bob' })
        const lines = Array.from(
          { length: 1200 },
          (_, i) => address + '-' + String(i).padStart(4, '0')
        )
        if (index < 2) {
          if ((await chat.exportMessages(id)).length) throw Error('nonempty new profile')
          await db.meshMessages.bulkAdd(
            lines.map((text, i) => ({
              account: address,
              dialogId: id,
              id: text,
              dedupKey: text,
              senderTs: 1,
              ts: Math.floor(i / 3),
              senderName: null,
              senderId: 'me',
              text,
              status: 'sent',
              mine: true,
            }))
          )
        }
        await chat.openDialog(id)
        const same = (messages: { text: string }[], expected: string[]) =>
          messages.length === expected.length && messages.every((m, i) => m.text === expected[i])
        const pages = [same(chat.messages[id], lines.slice(-500))]
        const old = same(await chat.exportMessages(id, { since: 1, until: 5 }), lines.slice(3, 15))
        let calls = 0
        let cancelled = false
        try {
          await chat.exportMessages(id, {
            check: () => {
              if (++calls === 2) throw Error('cancel')
            },
          })
        } catch (e) {
          cancelled = e instanceof Error && e.message === 'cancel'
        }
        if (chat.messages[id].length !== 500) throw Error('export changed the open window')
        await chat.loadOlder(id)
        pages.push(same(chat.messages[id], lines.slice(-1000)))
        await chat.loadOlder(id)
        pages.push(same(chat.messages[id], lines))
        return {
          old,
          cancelled,
          calls,
          pages,
          more: chat.hasOlder(id),
          all: same(await chat.exportMessages(id), lines),
        }
      },
      { address, index }
    )
    expect(result).toEqual({
      old: true,
      cancelled: true,
      calls: 2,
      pages: [true, true, true],
      more: false,
      all: true,
    })
  }
})
