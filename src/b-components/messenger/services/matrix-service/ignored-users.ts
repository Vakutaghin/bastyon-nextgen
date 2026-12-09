import type { MatrixClient } from 'matrix-js-sdk'

type IgnoreClient = Pick<MatrixClient, 'getIgnoredUsers' | 'setIgnoredUsers'>
const pending = new WeakMap<IgnoreClient, Promise<string[]>>()

/** Matrix replaces the entire ignore list. Serialize edits from chats and account blocks. */
export async function setUserIgnored(client: IgnoreClient, userId: string, ignored: boolean) {
  async function write(): Promise<string[]> {
    const users = new Set(client.getIgnoredUsers())
    if (users.has(userId) === ignored) return [...users]
    if (ignored) users.add(userId)
    else users.delete(userId)
    const next = [...users]
    await client.setIgnoredUsers(next)
    return next
  }
  const previous = pending.get(client)
  const request = previous ? previous.then(write, write) : write()
  pending.set(client, request)
  try {
    return await request
  } finally {
    if (pending.get(client) === request) pending.delete(client)
  }
}
