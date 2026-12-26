import { useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { useMessengerStore } from '../store'

export function useMeshAddresses() {
  const store = useMessengerStore()
  const { t, locale } = useI18n()
  const busy = ref(false)
  const confirm = ref('')
  type Row = (typeof store.meshAddresses)[number]
  const key = (row: Row) => [row.room, row.contact, row.net, row.kind, row.ts].join('/')
  const date = (ts: number) => new Date(ts * 1000).toLocaleString(String(locale.value))
  async function change(row: Row) {
    if (busy.value || !row.action || !row.enabled) return
    if (confirm.value !== key(row)) {
      confirm.value = key(row)
      return
    }
    confirm.value = ''
    busy.value = true
    try {
      if (!(await store.changeMeshAddress(row.contact, row.net, row.action, row.ts)))
        appToast.error({ message: t('messenger.notSent') })
    } finally {
      busy.value = false
    }
  }
  function toggle(row: Row) {
    if (row.automatic) store.cancelMeshReply(row.room, row.net)
    else if (row.canEnable && !store.enableMeshReply(row.room, row.net))
      appToast.error({ message: t('mesh.share.failed') })
  }
  const routes = useMeshRoutesStore()
  function toggleBlock(row: Row) {
    if (
      row.action !== 'forget' ||
      row.net !== 'lxmf' ||
      routes.routeFor(row.contact)?.binding.dest !== row.dest
    )
      return
    confirm.value = ''
    if (!routes.toggleLxmfBlock(row.dest)) appToast.error({ message: t('mesh.route.unsaved') })
  }
  return { t, store, busy, confirm, key, date, change, toggle, toggleBlock, routes }
}
