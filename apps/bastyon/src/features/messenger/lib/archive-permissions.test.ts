import { it, expect } from 'vitest'
import { canRedactOthers } from './redaction-rights'
import { ARCHIVE_REDACT_EVENT, archiveRedactIds } from './archive-redact'
it.each(['11', '12'])('honors creator rights only in supported room versions (%s)', (version) => {
  const room = {
    currentState: {
      getStateEvents: (type: string) =>
        type === 'm.room.create'
          ? {
              getSender: () => 'alice',
              getContent: () => ({ room_version: version, additional_creators: ['bob'] }),
            }
          : { getContent: () => ({ users: { mod: 60 }, redact: 50 }) },
    },
  }
  expect(canRedactOthers(room, 'alice')).toBe(version === '12')
  expect(canRedactOthers(room, 'bob')).toBe(version === '12')
  expect(canRedactOthers(room, 'mallory')).toBe(false)
  expect(canRedactOthers(room, 'mod')).toBe(true)
})
it('reads legacy and namespaced archive events', () => {
  for (const key of ['redacts', 'app.bastyon.event_ids'])
    expect(archiveRedactIds(ARCHIVE_REDACT_EVENT, { [key]: ['$ok', 42, 'no'] })).toEqual(['$ok'])
})
