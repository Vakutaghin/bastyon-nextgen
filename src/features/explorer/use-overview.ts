import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNodeInfo, useCoinInfo, useLastBlocks } from '@/composables/use-block-explorer-queries'
import { formatExplorerNumber as formatNumber } from './format-explorer'
export function useOverview() {
  const { t } = useI18n()

  // Технический placeholder (em-dash) — не локализуется.
  const EM_DASH = '—'

  const { data: nodeInfo, isLoading: nodeInfoLoading, error: nodeInfoError } = useNodeInfo()
  const { data: coinInfo } = useCoinInfo()
  const {
    data: lastBlocksResp,
    isLoading: lastBlocksLoading,
    error: lastBlocksError,
  } = useLastBlocks(20)

  const now = ref(Math.floor(Date.now() / 1000))
  let tickHandle: number | null = null

  onMounted(() => {
    tickHandle = window.setInterval(() => {
      now.value = Math.floor(Date.now() / 1000)
    }, 1000)
  })

  onBeforeUnmount(() => {
    if (tickHandle !== null) window.clearInterval(tickHandle)
  })

  const nodeInfoData = computed(() => nodeInfo.value?.data)

  const tipHeightLabel = computed(() => {
    const h = nodeInfoData.value?.lastblock?.height
    return h !== undefined ? `#${formatNumber(h)}` : EM_DASH
  })

  const tipHash = computed(() => nodeInfoData.value?.lastblock?.hash ?? '')
  const tipTime = computed(() => nodeInfoData.value?.lastblock?.time ?? 0)
  const tipNtxLabel = computed(() => {
    const n = nodeInfoData.value?.lastblock?.ntx
    return n !== undefined ? t('explorerPage.txCount', { n }) : EM_DASH
  })

  const chainLabel = computed(() => {
    const c = nodeInfoData.value?.chain
    // Названия сетей — технические идентификаторы, не локализуются.
    return c === 'main' ? 'main' : c === 'test' ? 'testnet' : EM_DASH
  })

  const versionLabel = computed(() => nodeInfoData.value?.version ?? EM_DASH)

  const netStakeLabel = computed(() => {
    const w = nodeInfoData.value?.netstakeweight
    if (!w) return EM_DASH
    // Огромные числа — показываем в компактной форме.
    return new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(w)
  })

  const emissionLabel = computed(() => {
    const e = coinInfo.value?.data?.emission
    if (e === null || e === undefined) return EM_DASH
    return formatNumber(e)
  })

  // getlastblocks возвращает блоки по возрастанию высоты — переворачиваем, чтобы
  // сверху был самый свежий.
  const lastBlocks = computed(() => {
    const arr = lastBlocksResp.value?.data
    if (!Array.isArray(arr)) return []
    return [...arr].sort((a, b) => b.height - a.height)
  })

  const serverLabel = computed(() => nodeInfo.value?.node ?? EM_DASH)
  return {
    EM_DASH,
    nodeInfoLoading,
    nodeInfoError,
    lastBlocksLoading,
    lastBlocksError,
    now,
    nodeInfoData,
    tipHeightLabel,
    tipHash,
    tipTime,
    tipNtxLabel,
    chainLabel,
    versionLabel,
    netStakeLabel,
    emissionLabel,
    lastBlocks,
    serverLabel,
  }
}
