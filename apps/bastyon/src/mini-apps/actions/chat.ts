/**
 * Chat handlers (этап 5.7):
 *
 * - `chat.getOrCreateRoom` — создать/получить Matrix room с пользователями
 * - `chat.send` — отправить сообщение в room
 * - `chat.openRoom` — открыть room в UI
 *
 * Legacy эквиваленты — [index.js:730-805](../../../../___original-repos/pocketnet.gui/js/lib/apps/index.js#L730-L805).
 *
 */

import { APP_TX_TIMEOUT_MS } from './types'
import { ActionSchemas } from './_schema'
import type { ActionDefinition, ActionMap } from './types'

const getOrCreateRoom: ActionDefinition<
  { users: string[]; parameters?: unknown },
  Record<string, unknown>
> = {
  schema: ActionSchemas['chat.getOrCreateRoom'],
  permissions: ['chat'],
  authorization: true,
  rateLimitClass: 'normal',
  timeoutMs: APP_TX_TIMEOUT_MS,
  handler: async ({ data, host, app, signal }) =>
    host.chatGetOrCreateRoom(
      data.users,
      data.parameters,
      ...(host.chatGuard ? [host.chatGuard(app, signal)] : [])
    ),
}

const send: ActionDefinition<{ roomid: string; content: unknown }, Record<string, unknown>> = {
  schema: ActionSchemas['chat.send'],
  permissions: ['chat'],
  authorization: true,
  rateLimitClass: 'normal',
  timeoutMs: APP_TX_TIMEOUT_MS,
  handler: async ({ data, host, app, signal }) =>
    host.chatSendMessage(
      data.roomid,
      data.content,
      ...(host.chatGuard ? [host.chatGuard(app, signal)] : [])
    ),
}

const openRoom: ActionDefinition<{ roomid: string }, void> = {
  schema: ActionSchemas['chat.openRoom'],
  authorization: true,
  permissions: ['chat'],
  rateLimitClass: 'normal',
  timeoutMs: APP_TX_TIMEOUT_MS,
  handler: async ({ data, host, app, signal }) =>
    host.chatOpenRoom(data.roomid, ...(host.chatGuard ? [host.chatGuard(app, signal)] : [])),
}

export const CHAT_ACTIONS = {
  'chat.getOrCreateRoom': getOrCreateRoom,
  'chat.send': send,
  'chat.openRoom': openRoom,
} as const satisfies ActionMap
