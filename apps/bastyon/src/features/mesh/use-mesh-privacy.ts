import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAddressFromMatrixId } from '@/features/messenger/helpers'
import { useMessengerStore } from '@/features/messenger/store'
import { ROUTE_ORDER, useMeshRoutesStore } from '@/mesh/store/mesh-routes-store'
import type { LxmfRule } from '@/mesh/store/lxmf-policy'
import { appToast } from '@/services/toast/app-toast'

export function useMeshPrivacy() {
  const { t, locale } = useI18n()
  const store = useMessengerStore()
  const routes = useMeshRoutesStore()
  const address = ref('')
  const net = ref('')
  const query = ref('')
  const day = ref('')
  const policy = computed(() => routes.lxmfSettings())
  const knownOnly = computed({
    get: () => policy.value.knownOnly,
    set: (value: boolean) => {
      routes.setKnownOnly(value)
    },
  })
  const valid = computed(() => /^[a-f0-9]{32}$/i.test(address.value.trim()))
  function set(dest: string, rule: LxmfRule | null) {
    if (!routes.setLxmfRule(dest, rule)) appToast.error({ message: t('mesh.route.unsaved') })
    else address.value = ''
  }
  const peers = computed(() => {
    const map = new Map<string, { name: string; room: string }>()
    for (const d of store.dialogs) {
      if (d.group || !d.partner.id.startsWith('@')) continue
      const contact = getAddressFromMatrixId(d.partner.id)
      if (contact && !map.has(contact)) map.set(contact, { name: d.partner.name, room: d.id })
    }
    return map
  })
  const recipients = computed(() =>
    routes.recipients().map((c) => {
      const date = new Date(c.ts * 1000)
      const peer = peers.value.get(c.contact)
      const localDay = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10)
      return {
        ...c,
        room: peer?.room,
        name: peer?.name,
        day: localDay,
        when: date.toLocaleString(String(locale.value)),
        dest: 'dest' in c ? c.dest : '',
      }
    })
  )
  const filtered = computed(() =>
    recipients.value.filter(
      (c) =>
        (!net.value || net.value === c.net) &&
        (!day.value || day.value === c.day) &&
        [c.contact, c.name, c.dest]
          .join(' ')
          .toLowerCase()
          .includes(query.value.trim().toLowerCase())
    )
  )
  async function open(room: string) {
    await store.openMessenger()
    await store.openChat(room)
  }
  return {
    t,
    store,
    routes,
    policy,
    knownOnly,
    set,
    address,
    valid,
    recipients,
    filtered,
    open,
    net,
    nets: ROUTE_ORDER,
    day,
    query,
  }
}
