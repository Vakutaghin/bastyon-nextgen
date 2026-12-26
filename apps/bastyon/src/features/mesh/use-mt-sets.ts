import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMeshtasticConnectionStore } from '@/mesh/store/meshtastic-connection-store'
import type { ChannelMode, ChannelPlan } from '@/mesh/meshtastic/channel-plan'
import type { ChannelSetShare } from '@/mesh/meshtastic/codec'
import { presetName, REGION_CHOICES } from '@/mesh/meshtastic/constants'
import { meshErrorCode } from '@/mesh/store/radio-common'
import { useCopy, useMeshErrorText, useMeshAction } from './use-mesh-page'

export function useMtSets() {
  const { t } = useI18n()
  const mt = useMeshtasticConnectionStore()
  const link = ref('')
  const scanner = ref(false)
  const mode = ref<ChannelMode>('add')
  const preview = shallowRef<{ plan: ChannelPlan; share: ChannelSetShare }>()
  const error = ref('')
  const qr = ref('')
  const busy = ref(false)
  const copy = useCopy(),
    act = useMeshAction(),
    errorText = useMeshErrorText()
  const radio = computed(() => {
    const l = preview.value?.share.lora
    return l
      ? [
          REGION_CHOICES.find((r) => r.code === l.region)?.id ?? l.region,
          l.usePreset ? presetName(l.modemPreset) : 'Custom',
        ].join(' / ')
      : ''
  })
  let revision = 0
  function reset() {
    revision++
    preview.value = undefined
    qr.value = ''
    error.value = ''
  }
  watch([link, mode, () => mt.channels, () => mt.lora, () => mt.session], reset, { flush: 'sync' })
  function cancel() {
    reset()
    link.value = ''
    scanner.value = false
    mode.value = 'add'
  }
  async function inspect() {
    reset()
    const ticket = revision
    const session = mt.session
    if (!session) return
    try {
      const { decodeChannelUrl } = await import('@/mesh/meshtastic/codec')
      const share = decodeChannelUrl(link.value)
      if (ticket !== revision) return
      if (!share) {
        error.value = t('mesh.errors.bad_channel_link')
        return
      }
      const plan = await session.previewChannels(share, mode.value)
      if (ticket === revision) preview.value = { plan, share }
    } catch (e) {
      if (ticket === revision) error.value = errorText(meshErrorCode(e))
    }
  }
  function scan(url: string) {
    scanner.value = false
    link.value = url
    void inspect()
  }
  async function apply() {
    const session = mt.session,
      data = preview.value
    if (!session || busy.value || !data?.plan.changes.length) return
    busy.value = true
    try {
      if (await act(() => session.importChannels(data.share, mode.value), t('mesh.mt.tools.saved')))
        cancel()
    } finally {
      busy.value = false
    }
  }
  async function showQr() {
    cancel()
    const ticket = revision
    const url = mt.session?.channelUrl()
    if (!url) return
    await act(async () => {
      const { generateQRCode } = await import('@/blockchain/utils/qr-code')
      const image = await generateQRCode(url, { width: 640 })
      if (ticket === revision) qr.value = image
    })
  }
  async function copySet() {
    const url = mt.session?.channelUrl()
    if (url) await copy(url, t('mesh.mt.channels.linkCopied'))
  }
  return {
    t,
    link,
    scanner,
    mode,
    preview,
    error,
    qr,
    busy,
    radio,
    cancel,
    inspect,
    scan,
    apply,
    showQr,
    copySet,
  }
}
