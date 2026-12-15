import { expect, it, vi } from 'vitest'
import { setUserIgnored } from './ignored-users'

it.each([true, false])(
  'serializes edits for the same Matrix account (first succeeds: %s)',
  async (success) => {
    let list = ['@other:example']
    let finish!: () => void
    const client = {
      getIgnoredUsers: () => list,
      setIgnoredUsers: vi.fn(async (next: string[]) => {
        list = next
        return {}
      }),
    }
    client.setIgnoredUsers.mockImplementationOnce(async (next) => {
      await new Promise<void>((resolve) => {
        finish = resolve
      })
      if (!success) throw new Error('offline')
      list = next
      return {}
    })
    const first = setUserIgnored(client, '@alice:example', true)
    const second = setUserIgnored(client, '@bob:example', true)
    expect(client.setIgnoredUsers).toHaveBeenCalledTimes(1)
    finish()
    await Promise.allSettled([first, second])
    expect(await second).toEqual(
      success
        ? ['@other:example', '@alice:example', '@bob:example']
        : ['@other:example', '@bob:example']
    )
  }
)
