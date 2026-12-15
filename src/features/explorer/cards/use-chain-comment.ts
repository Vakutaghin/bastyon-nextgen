import type { RouteLocationRaw } from 'vue-router'
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { extractErrorMessage } from '@/helpers/common/extract-error-message'
import { userName } from '@/services/user-names'
import { CHAIN_LINK_KEY } from './chain-link'
import {
  commentCoins,
  fetchComment,
  fetchTransactions,
  parseCommentMessage,
} from './chain-info-data'

export function useChainComment(p: { id: string; postId: string }) {
  const { t } = useI18n()
  const openInChainModal = inject(CHAIN_LINK_KEY, null)

  // Технический placeholder (em-dash) — не локализуется.
  const EM_DASH = '—'

  const {
    data: commentData,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['explorer', 'chain-info', 'comment', computed(() => `${p.postId}:${p.id}`)] as const,
    queryFn: () => fetchComment(p.postId, p.id),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
  const comment = computed(() => commentData.value ?? null)

  // Транзакция первой версии: в ней монеты, приложенные к комментарию.
  const { data: txs } = useQuery({
    queryKey: ['explorer', 'chain-info', 'txs', computed(() => [p.id])] as const,
    queryFn: () => fetchTransactions([p.id]),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
  const tx = computed(() => txs.value?.find((x) => x.txid === p.id))
  const coins = computed(() => (comment.value ? commentCoins(tx.value, comment.value.address) : 0))

  const authorName = computed(() =>
    comment.value ? userName(comment.value.address, comment.value.userprofile?.name) : ''
  )
  const text = computed(() => parseCommentMessage(comment.value?.msg))
  /** Ответ на ответ — answerid, ответ на комментарий верхнего уровня — parentid. */
  const replyTo = computed(() => comment.value?.answerid || comment.value?.parentid || '')

  const errorMessage = computed(() =>
    error.value
      ? t('chainInfo.loadFailed', { msg: extractErrorMessage(error.value) })
      : t('chainInfo.notFound')
  )

  const showRaw = ref(false)
  const rawJson = computed(() => {
    if (!comment.value) return ''
    const rest: Record<string, unknown> = { ...comment.value }
    delete rest.userprofile
    return JSON.stringify(rest, null, 2)
  })

  function txRoute(txid: string): RouteLocationRaw {
    return { name: 'explorer-tx', params: { txid } }
  }

  function openPost(txid: string): void {
    openInChainModal?.({ kind: 'post', txid })
  }

  function openComment(id: string): void {
    if (comment.value) openInChainModal?.({ kind: 'comment', id, postId: comment.value.postid })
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
    comment,
    tx,
    coins,
    authorName,
    text,
    replyTo,
    showRaw,
    rawJson,
    openPost,
    openComment,
    openAccount,
  }
}
