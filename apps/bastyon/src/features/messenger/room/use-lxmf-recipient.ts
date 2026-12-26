import { computed, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useAuthStore } from '@/blockchain'
import { dialogs } from '@/services/dialogs'
import { appToast } from '@/services/toast/app-toast'
import type { MeshDialogRecord } from '@/db/types'

export function useLxmfRecipient(dialog: Ref<MeshDialogRecord | null>) {
  const routes = useMeshRoutesStore()
  const rns = useReticulumStore()
  const { t } = useI18n()
  const dest = computed(() => (dialog.value?.network === 'lxmf' ? dialog.value.peerKey : null))
  const owner = computed(() => (dest.value ? routes.contactForDest(dest.value) : null))
  const signature = computed(() => routes.routeFor(owner.value)?.binding.sig)
  const recipient = computed(() =>
    dest.value
      ? ['LXMF', dest.value, owner.value ? t('mesh.linked') : t('mesh.announced')].join(' · ')
      : ''
  )
  let changed = false
  let confirmed = false
  watch(
    [dialog, dest, owner, signature],
    ([d], [previous]) => {
      changed = !!d && previous === d
      confirmed = false
    },
    { flush: 'sync' }
  )

  async function verify() {
    const d = dialog.value
    if (d?.network !== 'lxmf') return true
    const current = () =>
      !changed && d === dialog.value && !!dest.value && d.account === useAuthStore().address
    if (!current()) {
      appToast.error({ message: t('mesh.peerChanged') })
      return false
    }
    const name = d.name
    const ambiguous = rns.contacts.some((p) => p.dest !== dest.value && p.name === name)
    if (confirmed || (owner.value && !ambiguous)) return true
    const accepted = await new Promise<boolean>((resolve) => {
      dialogs.confirm({
        title: t('mesh.checkPeer'),
        content: [name, recipient.value, owner.value].filter(Boolean).join(' · '),
        okText: t('messenger.send'),
        cancelText: t('messenger.cancel'),
        centered: true,
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
        afterClose: () => resolve(false),
      })
    })
    if (!accepted) return false
    if (!current() || name !== d.name) {
      appToast.error({ message: t('mesh.peerChanged') })
      return false
    }
    confirmed = true
    return true
  }
  const blocked = computed(() => !!dest.value && routes.blockedDest(dest.value))
  function toggleBlock() {
    const address = dest.value
    if (!address) return
    if (!routes.toggleLxmfBlock(address)) appToast.error({ message: t('mesh.route.unsaved') })
  }
  return { recipient, verify, blocked, toggleBlock }
}
