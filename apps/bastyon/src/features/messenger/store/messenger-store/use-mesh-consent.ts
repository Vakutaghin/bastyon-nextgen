import { computed, shallowRef, watch } from 'vue'
import { useAuthStore } from '@/blockchain'
import { verifyBinding, type MeshNet } from '@/mesh/binding'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { matrixService } from '../../services/matrix-service'
import type { Message } from '../../types'

type Permission = {
  room: string
  partner: string
  contact: string
  net: MeshNet
  owner: string
  local: string
  remote: string
  since: number
  after: number
  previous: number
}

function localKey(net: MeshNet) {
  if (net === 'lxmf') {
    const rns = useReticulumStore()
    return rns.status === 'running' ? rns.address : null
  }
  if (net === 'meshcore') {
    const mc = useMeshConnectionStore()
    return mc.status === 'connected' ? mc.session?.self.publicKey : null
  }
  const mt = useMeshtasticConnectionStore()
  return mt.status === 'connected' && mt.self?.publicKey
    ? mt.self.nodeNum + '/' + mt.self.publicKey
    : null
}

// One reply, to this specific joined DM, for the same pair of network keys.
// Never recreate permission from a timeline, storage or a previous session.
export function useMeshConsent(
  roomPeer: (id: string) => { contact: string; partner: string } | null,
  online: (id: string) => boolean,
  send: (room: string, selected: MeshNet[], check: () => boolean) => Promise<string>
) {
  const routes = useMeshRoutesStore()
  const grants = shallowRef<Permission[]>([])
  const sending = new Set<Permission>()
  function blocked(contact: string, partner: string) {
    return (
      routes.blockedContact(contact) ||
      useUserRelationsStore().isBlocked(contact) ||
      !!matrixService.getClient()?.getIgnoredUsers?.().includes(partner)
    )
  }
  function snapshot(room: string, net: MeshNet) {
    const peer = roomPeer(room)
    const owner = useAuthStore().address
    const local = localKey(net)
    if (!owner || !peer || !local || !online(room) || blocked(peer.contact, peer.partner))
      return null
    const current = matrixService.getRoom(room)
    if (
      current?.getMyMembership?.() !== 'join' ||
      current.getJoinedMembers?.().length !== 2 ||
      !current.getJoinedMembers().some((m: { userId: string }) => m.userId === peer.partner)
    )
      return null
    if ((current.getInvitedAndJoinedMemberCount?.() ?? 2) !== 2) return null
    const route = routes.routesFor(peer.contact).find((r) => r.binding.net === net)
    const previous = routes.recipients().find((r) => r.contact === peer.contact && r.net === net)
    if (!route || route.conflict || (previous && previous.kind !== 'shared')) return null
    const { dest, key, ts } = route.binding
    return {
      room,
      net,
      ...peer,
      owner,
      local,
      remote: dest + '/' + key,
      since: Date.now(),
      after: ts,
      previous: previous?.ts ?? 0,
    }
  }
  function valid(p: Permission) {
    const next = snapshot(p.room, p.net)
    return (
      next &&
      next.owner === p.owner &&
      next.partner === p.partner &&
      next.contact === p.contact &&
      next.local === p.local &&
      next.remote === p.remote &&
      next.previous === p.previous
    )
  }
  function prune() {
    const keep = grants.value.filter(valid)
    if (keep.length !== grants.value.length) grants.value = keep
  }
  watch(() => grants.value.map(valid), prune, { flush: 'sync' })
  function cancel(room: string, net: MeshNet) {
    grants.value = grants.value.filter((p) => p.room !== room || p.net !== net)
  }
  function enable(room: string, net: MeshNet) {
    const grant = snapshot(room, net)
    if (!grant) return false
    cancel(room, net)
    grants.value = [...grants.value, grant]
    return true
  }
  async function reply(msg: Message) {
    const raw = msg.rawContent
    if (
      !msg.encrypted ||
      msg.editedAt ||
      !msg.id.startsWith('$') ||
      !raw?.bastyonMesh ||
      raw.bastyonMeshAuto ||
      raw.bastyonMeshRevoke ||
      raw.bastyonMeshAck
    )
      return
    const candidates = grants.value.filter(
      (p) =>
        p.room === msg.chatId &&
        p.partner === msg.senderId &&
        !sending.has(p) &&
        msg.timestamp > p.since &&
        valid(p)
    )
    if (!candidates.length) return
    const bindings = (
      Array.isArray(raw.bastyonMesh) ? raw.bastyonMesh.slice(0, 3) : [raw.bastyonMesh]
    ).map(verifyBinding)
    const matching = candidates.filter((p) =>
      bindings.some(
        (b) =>
          b &&
          b.net === p.net &&
          b.ts > p.after &&
          b.bastyon === p.contact &&
          b.sig === routes.routeFor(p.contact, p.net)?.binding.sig
      )
    )
    if (!matching.length) return
    for (const p of matching) sending.add(p)
    try {
      await send(
        msg.chatId,
        matching.map((p) => p.net),
        () =>
          matching.every(
            (p) =>
              grants.value.includes(p) &&
              valid(p) &&
              bindings.some((b) => b && b.sig === routes.routeFor(p.contact, p.net)?.binding.sig)
          )
      )
    } finally {
      for (const p of matching) sending.delete(p)
      grants.value = grants.value.filter((p) => !matching.includes(p))
    }
  }
  return {
    blocked,
    reply,
    prune,
    cancel,
    enable,
    canEnable: (id: string, net: MeshNet) => !!snapshot(id, net),
    list: computed(() => grants.value.map(({ room, contact, net }) => ({ room, contact, net }))),
    waiting: (room: string) => grants.value.some((p) => p.room === room),
  }
}
