import type { RouteLocationRaw } from 'vue-router'
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { extractErrorMessage } from '@/helpers/common/extract-error-message'
import { userName } from '@/services/user-names'
import { CHAIN_LINK_KEY } from './chain-link'
import {
  contentVersions,
  fetchContent,
  fetchContentActions,
  fetchTransactions,
  storedContent,
  textLength,
  type ContentVersion,
} from './chain-info-data'

export function useChainPost(p: { txid: string }) {
  const { t } = useI18n()
  const openInChainModal = inject(CHAIN_LINK_KEY, null)

  // Технический placeholder (em-dash) — не локализуется.
  const EM_DASH = '—'

  const TYPE_TITLE_KEYS: Record<string, string> = {
    share: 'explorerShared.titlePost',
    video: 'explorerShared.titleVideo',
    article: 'explorerShared.titleArticle',
    stream: 'explorerShared.titleStream',
    audio: 'explorerShared.titleAudio',
  }

  // Ключи — под ['explorer']: «Повторить» в ExplorerError перезапрашивает их тоже.
  const {
    data: contentData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['explorer', 'chain-info', 'content', computed(() => p.txid)] as const,
    queryFn: () => fetchContent(p.txid),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
  const content = computed(() => contentData.value ?? null)

  const { data: actions } = useQuery({
    queryKey: ['explorer', 'chain-info', 'actions', computed(() => p.txid)] as const,
    queryFn: () => fetchContentActions(p.txid),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  const versions = computed<ContentVersion[]>(() =>
    content.value ? contentVersions(content.value) : []
  )
  const editCount = computed(() => Math.max(0, versions.value.length - 1))
  const versionIds = computed(() => versions.value.map((v) => v.txid))

  const { data: versionTxs } = useQuery({
    queryKey: ['explorer', 'chain-info', 'txs', versionIds] as const,
    queryFn: () => fetchTransactions(versionIds.value),
    enabled: computed(() => versionIds.value.length > 0),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
  const txById = computed(() =>
    Object.fromEntries((versionTxs.value ?? []).map((tx) => [tx.txid, tx]))
  )

  const publication = computed(() => (content.value ? txById.value[content.value.txid] : undefined))
  const lastEdit = computed(() => {
    const last = versions.value[versions.value.length - 1]
    return editCount.value && last ? txById.value[last.txid] : undefined
  })

  function heightOf(v: ContentVersion): number {
    return v.height ?? txById.value[v.txid]?.height ?? 0
  }

  const authorName = computed(() =>
    content.value ? userName(content.value.address, content.value.userprofile?.name) : ''
  )
  const typeLabel = computed(() =>
    t(TYPE_TITLE_KEYS[content.value?.type ?? ''] ?? 'explorerShared.titleContent')
  )
  const isDeleted = computed(() => {
    const d = content.value?.deleted
    return d === true || d === 'true' || content.value?.type === 'delete'
  })
  const textChars = computed(() => textLength(content.value?.m))

  const errorMessage = computed(() =>
    error.value
      ? t('chainInfo.loadFailed', { msg: extractErrorMessage(error.value) })
      : t('chainInfo.notFound')
  )

  const showRaw = ref(false)
  const rawJson = computed(() =>
    content.value ? JSON.stringify(storedContent(content.value), null, 2) : ''
  )

  function txRoute(txid: string): RouteLocationRaw {
    return { name: 'explorer-tx', params: { txid } }
  }

  function openTx(txid: string): void {
    openInChainModal?.({ kind: 'tx', txid })
  }

  function openPost(txid: string): void {
    openInChainModal?.({ kind: 'post', txid })
  }

  function openAccount(address: string): void {
    openInChainModal?.({ kind: 'account', address })
  }

  return {
    t,
    EM_DASH,
    isLoading,
    error,
    errorMessage,
    txRoute,
    content,
    actions,
    versions,
    editCount,
    txById,
    publication,
    lastEdit,
    heightOf,
    authorName,
    typeLabel,
    isDeleted,
    textChars,
    showRaw,
    rawJson,
    openTx,
    openPost,
    openAccount,
  }
}
