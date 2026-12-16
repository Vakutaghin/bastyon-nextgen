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
  const contactOf = (id: string | null) => {
    const d =
      ui.dialogs.find((d) => d.id === id) ?? (ui.activeDialog?.id === id ? ui.activeDialog : null)
    return d && !d.group && d.partner.id.startsWith('@')
      ? getAddressFromMatrixId(d.partner.id)
      : null
  }
  const matrix = (id: string) => mesh.matrixOnline.value && !mesh.state(id)?.forced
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
    }))
    const changes = routes
      .changesFor(contact)
      .filter((c) => c.kind !== 'forgotten')
      .map((c) => ({
        net: c.net,
        dest: 'dest' in c ? c.dest : '',
        ts: c.ts,
        kind: c.kind,
        action:
          c.kind === 'received'
            ? null
            : c.kind === 'pending'
              ? ('resend' as const)
              : ('revoke' as const),
      }))
    return [...rows, ...changes].map((row) => ({
      ...row,
      contact,
      enabled: row.action === 'forget' || matrix(id),
    }))
  })
  async function shareMeshBinding(id: string): Promise<'sent' | 'failed' | 'no_node'> {
    const run = session()
    const contact = contactOf(id)
    if (!contact || !matrix(id) || chat.getDirectPartnerAddress(id) !== contact) return 'failed'
    try {
      const bindings = await routes.ownBindings(contact)
      if (!bindings.length) return 'no_node'
      if (session() !== run || !matrix(id) || contactOf(id) !== contact) return 'failed'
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
        JSON.stringify({ body, bastyonMesh: bindings }),
        undefined,
        undefined,
        { requireEncryption: true, meshPartner: contact }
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
    action: 'forget' | 'revoke' | 'resend'
  ) {
    const id = ui.activeChatId
    if (!id || contactOf(id) !== contact) return false
    if (action === 'forget') {
      routes.forget(contact, net)
      return true
    }
    if (!matrix(id) || chat.getDirectPartnerAddress(id) !== contact) return false
    const proof = routes.revoke(contact, net)
    if (!proof) return false
    try {
      const body = t('mesh.route.withdrawn', { net: t('mesh.networks.' + net) })
      await chat.sendTextContent(
        id,
        JSON.stringify({ body, bastyonMeshRevoke: proof }),
        undefined,
        undefined,
        { requireEncryption: true, meshPartner: contact }
      )
      return true
    } catch {
      return false
    }
  }
  return { meshAddresses, shareMeshBinding, changeMeshAddress }
}
