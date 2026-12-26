import { computed, ref, watch, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMeshConnectionStore } from '@/mesh/store/mesh-connection-store'
import {
  contactLink,
  parseContact,
  contactState,
  pathNodes,
  type ContactCard,
} from '@/mesh/meshcore/contacts'
import { supported, type Access, type Reading, type Probe } from '@/mesh/meshcore/repeater'
import { ADV_TYPE } from '@/mesh/meshcore/constants'
import { useCopy } from './use-mesh-page'

export function useMcTools() {
  const { t, te } = useI18n()
  const mc = useMeshConnectionStore()
  const copy = useCopy()
  const selected = ref('')
  const target = computed(() => mc.contacts.find((c) => c.publicKey === selected.value))
  const card = computed(
    () =>
      target.value ??
      (mc.self && { publicKey: mc.self.publicKey, name: mc.self.name, type: mc.self.advType })
  )
  const link = computed(() => (card.value ? contactLink(card.value) : ''))
  const raw = ref(''),
    scanner = ref(false),
    qr = ref(''),
    busy = ref(false),
    notice = ref(''),
    confirmShare = ref(false)
  const password = ref('')
  const access = ref<Access>()
  const readings = ref<Reading[]>([])
  const preview = ref<ContactCard | null>(null)
  const state = computed(
    () => preview.value && mc.self && contactState(preview.value, mc.self.publicKey, mc.contacts)
  )
  const now = ref(Date.now())
  const timer = setInterval(() => {
    now.value = Date.now()
    if (access.value && now.value >= access.value.until) {
      reset()
      notice.value = t('mesh.mc.expired')
    }
  }, 1000)
  const minute = computed(() => Math.floor(now.value / 60000) * 60)
  const path = computed(() => target.value && pathNodes(target.value, mc.contacts, minute.value))
  const actions: Probe[] = ['status', 'sensors', 'trace', 'version']
  const available = computed(() =>
    actions.filter(
      (action) => access.value && supported(mc.device?.firmwareVerCode ?? 0, action, access.value)
    )
  )
  const canLogin = computed(
    () =>
      (mc.device?.firmwareVerCode ?? 0) >= 3 &&
      mc.contacts.filter((c) => c.publicKey.startsWith(selected.value.slice(0, 8))).length === 1
  )
  let revision = 0
  function reset() {
    revision++
    mc.session?.logoutRepeater()
    access.value = undefined
    readings.value = []
    notice.value = ''
    scanner.value = false
    qr.value = ''
    password.value = ''
    confirmShare.value = false
    busy.value = false
  }
  watch([selected, () => mc.session], reset, { flush: 'sync' })
  watch(
    () => target.value?.type,
    () => {
      if (!target.value) selected.value = ''
      reset()
    },
    { flush: 'sync' }
  )
  watch(link, () => {
    qr.value = ''
    confirmShare.value = false
  })
  watch(
    raw,
    () => {
      preview.value = null
      notice.value = ''
    },
    { flush: 'sync' }
  )
  onScopeDispose(() => {
    clearInterval(timer)
    reset()
  })
  const fingerprint = (key: string) => key.match(/.{1,8}/g)?.join(' ')
  const label = (key: string) =>
    te('mesh.mc.' + key)
      ? t('mesh.mc.' + key)
      : te('mesh.mt.tools.' + key)
        ? t('mesh.mt.tools.' + key)
        : key
  function toggle(e: Event) {
    if (e.currentTarget instanceof HTMLDetailsElement && !e.currentTarget.open) {
      scanner.value = false
      password.value = ''
      confirmShare.value = false
      qr.value = ''
    }
  }
  function inspect(value: string) {
    scanner.value = false
    raw.value = value
    preview.value = parseContact(value)
    notice.value = preview.value ? '' : t('mesh.mc.invalid')
  }
  async function run(action: 'import' | 'qr' | 'share' | 'login' | Probe) {
    const s = mc.session,
      key = selected.value,
      ticket = revision
    if (!s || busy.value) return
    busy.value = true
    notice.value = ''
    try {
      if (action === 'import') {
        if (state.value !== 'new' || !preview.value) return
        const c = preview.value
        await s.importCard(c)
        if (ticket !== revision) return
        raw.value = ''
        selected.value = c.publicKey
        notice.value = t('mesh.mt.tools.saved')
      } else if (action === 'qr') {
        const url = link.value
        const { generateQRCode } = await import('@/blockchain/utils/qr-code')
        const image = await generateQRCode(url, { width: 560 })
        if (ticket === revision && link.value === url) qr.value = image
      } else if (action === 'share') {
        if (!confirmShare.value) return
        confirmShare.value = false
        await s.shareContact(key)
        if (ticket === revision) notice.value = t('mesh.device.advertSent')
      } else if (action === 'login') {
        const secret = password.value
        password.value = ''
        const a = await s.loginRepeater(key, secret)
        if (ticket === revision) access.value = a
        else s.logoutRepeater()
      } else {
        readings.value = []
        const data = await s.queryRepeater(key, action)
        if (ticket === revision) {
          readings.value = data
          if (!data.length) notice.value = t('mesh.mt.tools.empty')
        }
      }
    } catch {
      if (ticket === revision)
        notice.value = t(
          action === 'import'
            ? 'mesh.errors.rejected'
            : action === 'share'
              ? 'mesh.mc.noAdvert'
              : 'mesh.mt.tools.unavailable'
        )
    } finally {
      if (ticket === revision) busy.value = false
    }
  }
  return {
    t,
    mc,
    copy,
    selected,
    target,
    card,
    link,
    raw,
    scanner,
    qr,
    busy,
    notice,
    confirmShare,
    password,
    access,
    readings,
    preview,
    state,
    path,
    available,
    canLogin,
    fingerprint,
    label,
    inspect,
    toggle,
    run,
    reset,
    ADV_TYPE,
  }
}
