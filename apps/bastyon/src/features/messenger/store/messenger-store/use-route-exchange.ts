import { useMeshConsent } from './use-mesh-consent'
import { computed } from 'vue'
import { t } from '@/i18n'
import type { MeshNet } from '@/mesh/binding'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { getAddressFromMatrixId } from '../../helpers'
import type { useMessengerChatStore } from '../messenger-chat-store'
import type { useMessengerUiStore } from '../messenger-ui-store'
import type { useMeshRoutes } from './use-mesh-routes'

export function useRouteExchange(
  ui: ReturnType<typeof useMessengerUiStore>,
  chat: ReturnType<typeof useMessengerChatStore>,
  mesh: ReturnType<typeof useMeshRoutes>,
  session: () => number
) {
  const routes = useMeshRoutesStore()
  const dialogOf = (id: string | null) => {
    const d =
      ui.dialogs.find((d) => d.id === id) ?? (ui.activeDialog?.id === id ? ui.activeDialog : null)
    if (!d || d.group || !d.partner.id.startsWith('@')) return null
    const contact = getAddressFromMatrixId(d.partner.id)
    return contact ? { contact, partner: d.partner.id } : null
  }
  const contactOf = (id: string | null) => dialogOf(id)?.contact
  const peerOf = (id: string) => {
    const peer = dialogOf(id)
    return peer && chat.getDirectPartnerAddress(id) === peer.contact ? peer : null
  }
  const matrix = (id: string) => mesh.matrixOnline.value && !mesh.state(id)?.forced
  const consent = useMeshConsent(peerOf, matrix, share)
  const meshAddresses = computed(() => {
    const id = ui.activeChatId
    const contact = contactOf(id)
    if (!contact || !id) return []
    const rows = routes.routesFor(contact).map((r) => ({
      net: r.binding.net,
      dest: r.binding.dest,
      ts: r.binding.ts,
      kind: r.conflict ? 'conflict' : r.via,
      action: 'forget' as const,
      canEnable: !r.conflict && consent.canEnable(id, r.binding.net),
      automatic: consent.list.value.some((p) => p.room === id && p.net === r.binding.net),
    }))
    const changes = routes
      .changesFor(contact)
      .filter((c) => c.kind !== 'forgotten')
      .map((c) => ({
        net: c.net,
        dest: 'dest' in c ? c.dest : '',
        ts: c.ts,
        kind: c.kind,
        canEnable: false,
        automatic: false,
        action:
          c.kind === 'received'
            ? ('acknowledge' as const)
            : c.kind === 'shared'
              ? ('revoke' as const)
              : c.kind === 'pending' || c.kind === 'sent'
                ? ('resend' as const)
                : null,
      }))
    return [...rows, ...changes].map((row) => ({
      ...row,
      contact,
      room: id,
      enabled: row.action === 'forget' || matrix(id),
    }))
  })
  async function share(
    id: string,
    selected?: MeshNet[],
    stillAllowed?: () => boolean
  ): Promise<'sent' | 'failed' | 'no_node'> {
    const run = session()
    const peer = peerOf(id)
    if (!peer || !matrix(id) || consent.blocked(peer.contact, peer.partner)) return 'failed'
    const { contact, partner } = peer
    const previous = routes.recipients().filter((r) => r.contact === contact)
    const checkDirect = () => {
      if (
        session() !== run ||
        !matrix(id) ||
        peerOf(id)?.partner !== partner ||
        consent.blocked(contact, partner) ||
        (stillAllowed && !stillAllowed()) ||
        routes
          .recipients()
          .some(
            (r) =>
              r.contact === contact &&
              (!selected || selected.includes(r.net)) &&
              !previous.includes(r)
          )
      )
        throw new Error('Mesh exchange cancelled')
    }
    try {
      const bindings = await routes.ownBindings(contact, selected)
      if (!bindings.length) return 'no_node'
      checkDirect()
      const address = bindings
        .map((b) =>
          b.net === 'lxmf'
            ? 'Reticulum lxmf@' + b.dest
            : b.net === 'meshcore'
              ? 'MeshCore ' + b.dest.slice(0, 12)
              : 'Meshtastic !' + b.dest
        )
        .join(', ')
      const body = t('mesh.share.text', { address })
      await chat.sendTextContent(
        id,
        JSON.stringify({
          body,
          bastyonMesh: bindings,
          bastyonMeshAuto: selected ? true : undefined,
        }),
        undefined,
        undefined,
        { requireEncryption: true, meshPartner: contact, checkDirect }
      )
      if (session() === run) routes.markShared(contact, bindings)
      return 'sent'
    } catch {
      return 'failed'
    }
  }
  async function changeMeshAddress(
    contact: string,
    net: MeshNet,
    action: 'forget' | 'revoke' | 'resend' | 'acknowledge',
    expectedTs: number
  ) {
    const id = ui.activeChatId
    if (
      !id ||
      contactOf(id) !== contact ||
      !meshAddresses.value.some((r) => r.action === action && r.net === net && r.ts === expectedTs)
    )
      return false
    const run = session()
    if (action === 'forget') {
      routes.forget(contact, net)
      return true
    }
    if (!matrix(id) || chat.getDirectPartnerAddress(id) !== contact) return false
    const ack = action === 'acknowledge' ? routes.acknowledge(contact, net) : null
    const proof = action !== 'acknowledge' ? routes.revoke(contact, net) : null
    if (!proof && !ack) return false
    const checkDirect = () => {
      if (
        session() !== run ||
        !matrix(id) ||
        peerOf(id)?.contact !== contact ||
        (ack &&
          (consent.blocked(contact, peerOf(id)!.partner) ||
            !routes
              .changesFor(contact)
              .some((c) => c.kind === 'received' && c.proof.sig === ack.proof.sig))) ||
        (proof &&
          !routes
            .changesFor(contact)
            .some(
              (c) =>
                'proof' in c &&
                c.proof.sig === proof.sig &&
                (c.kind === 'pending' || c.kind === 'sent')
            ))
      )
        throw new Error('Mesh change cancelled')
    }
    try {
      checkDirect()
      const body = t(ack ? 'mesh.route.ackText' : 'mesh.route.withdrawn', {
        net: t('mesh.networks.' + net),
      })
      await chat.sendTextContent(
        id,
        JSON.stringify(ack ? { body, bastyonMeshAck: ack } : { body, bastyonMeshRevoke: proof }),
        undefined,
        undefined,
        { requireEncryption: true, meshPartner: contact, checkDirect }
      )
      if (session() !== run) return false
      if (ack) routes.restoreAck(ack, contact, true)
      else routes.restoreWithdrawal(proof, contact)
      return true
    } catch {
      return false
    }
  }
  return {
    meshAddresses,
    shareMeshBinding: (id: string) => share(id),
    changeMeshAddress,
    meshPermissions: consent.list,
    enableMeshReply: consent.enable,
    cancelMeshReply: consent.cancel,
    waitingForMesh: consent.waiting,
    replyToBinding: consent.reply,
    checkMeshPermissions: consent.prune,
  }
}
