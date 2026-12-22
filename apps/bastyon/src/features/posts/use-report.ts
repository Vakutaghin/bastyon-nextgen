import { onScopeDispose, ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { useReportStore, useUserRelationsStore } from '@/stores'
import { useAuthStore } from '@/blockchain'
import { useRelationActions } from '@/composables/use-relation-actions'
import type { DialogOptions } from '@/services/dialog-types'
// Причины для контента (пост/коммент) = gid'ы [1,2,3,4,6] из legacy (без #5
// «копирайт», который только для жалоб на пользователя). См. mdls.js complain.
export const REASON_GIDS = [1, 2, 3, 4, 6] as const
// gid 2 — «Детская эксплуатация» (CSAM): подсвечиваем как самую серьёзную.
export const CSAM_GID = 2

export function useReport(ask?: (options: DialogOptions) => void) {
  const { t } = useI18n()
  const reportStore = useReportStore()

  const selected = ref<number | null>(null)
  const sending = ref(false)
  const error = ref<string | null>(null)
  /**
   * Есть ли у аккаунта право жаловаться (бейдж «shark»): undefined — ещё
   * проверяем, null — не узнали (решит сеть при отправке).
   */
  const canFlag = ref<boolean | null | undefined>(undefined)

  const authStore = useAuthStore()
  const relations = useUserRelationsStore()
  const { confirmBlock } = useRelationActions(ask)
  const canBlockAuthor = computed<boolean>(
    () => !!reportStore.authorAddress && !relations.isBlocked(reportStore.authorAddress)
  )

  const title = computed<string>(() =>
    reportStore.type === 'comment' ? t('report.titleComment') : t('report.titlePost')
  )

  const canSend = computed<boolean>(
    () =>
      !sending.value &&
      selected.value !== null &&
      canFlag.value !== undefined &&
      canFlag.value !== false &&
      !!authStore.getUserAddress &&
      authStore.getUserAddress !== reportStore.authorAddress
  )

  let check = 0
  watch(
    () => authStore.getUserAddress,
    () => {
      if (reportStore.isOpen) reportStore.close()
    },
    { flush: 'sync' }
  )
  watch(
    [() => reportStore.isOpen, () => reportStore.contentHash, () => reportStore.authorAddress],
    async ([open]) => {
      const mine = ++check
      if (!open) return
      selected.value = null
      error.value = null
      sending.value = false
      canFlag.value = undefined
      const owner = authStore.getUserAddress
      try {
        const { accountCanFlag } = await import('@/blockchain/core/actions/complain-action')
        if (mine !== check) return
        const result = await accountCanFlag(owner ?? '')
        if (mine === check) canFlag.value = result
      } catch {
        if (mine === check) canFlag.value = null
      }
    },
    { immediate: true, flush: 'sync' }
  )
  onScopeDispose(() => {
    check++
  })
  /** Не «акуле» вместо жалобы — блокировка автора: его посты и комментарии пропадут. */
  function onBlockAuthor(): void {
    const address = reportStore.authorAddress
    reportStore.close()
    confirmBlock(address)
  }

  function handleCancel(): void {
    if (sending.value) return
    reportStore.close()
  }

  async function onSubmit(): Promise<void> {
    if (!reportStore.isOpen || !canSend.value || selected.value === null) return
    const mine = check
    const { contentHash, authorAddress } = reportStore
    const reason = selected.value
    sending.value = true
    error.value = null
    try {
      const { sendComplaint } = await import('@/blockchain/core/actions/complain-action')
      if (mine !== check) return
      await sendComplaint({ contentHash, authorAddress, reason })
      if (mine !== check) return
      appToast.success({ message: t('report.sentToast') })
      reportStore.close()
    } catch (e) {
      if (mine === check) error.value = userErrorText(e, t('report.failed'))
    } finally {
      if (mine === check) sending.value = false
    }
  }

  return {
    title,
    selected,
    sending,
    error,
    canFlag,
    canBlockAuthor,
    canSend,
    onBlockAuthor,
    handleCancel,
    onSubmit,
    reportStore,
  }
}
