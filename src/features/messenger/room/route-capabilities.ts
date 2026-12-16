import { truncateUtf8, utf8Length } from '@/mesh/bytes'
import { MAX_TEXT_LEN } from '@/mesh/meshcore/constants'
import { LXMF_FILES, LXMF_TEXT, mtLimit } from '@/mesh/relations'
import type { ActiveMeshRoute } from '../store/messenger-store/use-mesh-routes'
import type { Message } from '../types'
import { isMeshReplyable, isServerMessage } from '../lib/message-selection'

export function routeCapabilities(route: ActiveMeshRoute | null, target?: Message | null) {
  const matrix = !route?.blocked && !route?.viaMesh
  const net = route?.viaMesh ? route.net : null
  const compatible =
    !!target &&
    !target.deleted &&
    (matrix
      ? isServerMessage(target)
      : !!net &&
        net === target.transport &&
        target.chatId === route?.meshId &&
        isMeshReplyable(target))
  const media = matrix || net === 'lxmf'
  return {
    matrix,
    net,
    media,
    pkoin: matrix,
    reaction: compatible,
    reply: !target || compatible ? 'native' : 'quote',
    limit:
      net === 'lxmf'
        ? LXMF_TEXT
        : net === 'meshcore'
          ? MAX_TEXT_LEN
          : net === 'meshtastic'
            ? mtLimit(compatible)
            : 0,
    fileLimit: net === 'lxmf' ? LXMF_FILES : 0,
    reason: route?.blockedByKey
      ? 'mesh.chat.keyConflict'
      : route?.blocked
        ? 'mesh.chat.errors.not_connected'
        : net === 'lxmf'
          ? 'mesh.route.lxmfLimits'
          : net === 'meshcore'
            ? 'mesh.route.coreLimits'
            : net === 'meshtastic'
              ? 'mesh.route.radioLimits'
              : '',
  }
}
export function canReactOnRoute(route: ActiveMeshRoute | null, room: string | null, m: Message) {
  if (room === m.chatId && isMeshReplyable(m)) return true
  return routeCapabilities(route, m).reaction
}
export function withQuote(m: Message, body: string) {
  const text = (m.text || String(m.info?.name ?? '')).replace(/\s+/g, ' ').trim()
  return '> ' + truncateUtf8(text, 96) + (utf8Length(text) > 96 ? '...' : '') + '\n' + body
}
