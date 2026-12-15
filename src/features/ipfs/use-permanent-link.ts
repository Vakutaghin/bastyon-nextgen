import { computed, ref, watch } from 'vue'
import { buildNameLink, buildNameValue } from '@/helpers/ipfs/ipfs-viewer'
import type { IpfsShare } from '@/stores/ipfs-store'
import type { OwnName } from '@/stores/ipns-names-store'

export function usePermanentLink(
  props: { entry: OwnName | null; files: IpfsShare[]; busy: boolean },
  point: (file: IpfsShare) => void
) {
  const qr = ref('')
  /** CID выбранной новой версии. */
  const next = ref<string | undefined>()

  const link = computed(() => (props.entry ? buildNameLink(props.entry.name) : ''))
  const options = computed(() =>
    props.files
      .filter((f) => !f.key && buildNameValue(f) !== props.entry?.value)
      .map((f) => ({ value: f.cid, label: f.name }))
  )

  watch(
    link,
    async (value) => {
      qr.value = ''
      next.value = undefined
      if (!value) return
      try {
        const { generateQRCode } = await import('@/blockchain/utils/qr-code')
        const url = await generateQRCode(value, { width: 240, errorCorrectionLevel: 'M' })
        if (link.value === value) qr.value = url
      } catch {
        // Без QR ссылку всё равно можно скопировать.
      }
    },
    { immediate: true }
  )

  function apply(): void {
    const file = props.files.find((f) => f.cid === next.value)
    if (!props.busy && file && options.value.some((o) => o.value === next.value)) point(file)
  }

  watch(options, (list) => {
    if (!list.some((o) => o.value === next.value)) next.value = undefined
  })
  return { qr, next, link, options, apply }
}
