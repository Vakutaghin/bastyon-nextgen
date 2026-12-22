import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { ref, computed, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMessengerStore } from '@/features/messenger/store'
import { PkoinMessageDeliveryError } from '@/features/messenger/store/messenger-chat-store/use-message-sending'
import type { SendPkoinPayload } from '@/features/messenger/lib/pkoin-transfer'
import { userErrorText } from '@/helpers/common/user-error'
export function useChatTransfer(
  props: { open: boolean; chatId: string; toAddress: string },
  emit: { (e: 'sent', txid: string): void; (e: 'close'): void }
) {
  const store = useMessengerStore()
  const { t } = useI18n()

  const amount = ref('')
  const messageText = ref('')
  const amountError = ref<string | null>(null)
  const submitError = ref<string | null>(null)
  const sending = ref(false)
  preventReloadWhile(() => sending.value)
  const amountInputRef = ref<HTMLInputElement | null>(null)

  const setAmountInputRef = (el: unknown) => {
    if (!el) {
      amountInputRef.value = null
      return
    }
    if (el instanceof HTMLInputElement) {
      amountInputRef.value = el
      return
    }
    const maybe = (el as { $el?: unknown }).$el
    amountInputRef.value = maybe instanceof HTMLInputElement ? maybe : null
  }

  const numericAmount = computed<number>(() => {
    const normalized = amount.value.replace(',', '.')
    if (!/^\d*(\.\d{0,8})?$/.test(normalized)) return NaN
    const v = Number(normalized)
    return Number.isFinite(v) ? v : NaN
  })

  const canSubmit = computed<boolean>(() => {
    return Number.isFinite(numericAmount.value) && numericAmount.value > 0 && !amountError.value
  })

  const onAmountInput = (e: Event) => {
    const raw = (e.target as HTMLInputElement).value
    // Допускаем цифры + один разделитель . или ,
    const cleaned = raw.trim()
    amount.value = cleaned
    amountError.value = null
    submitError.value = null
  }

  /**
   * Транзакция ушла, сообщение в чат — нет: держим txid+payload, чтобы повторить
   * только сообщение. Пока не null, кнопка «Отправить» недоступна (V2).
   */
  const undelivered = ref<{ txid: string; payload: SendPkoinPayload } | null>(null)

  const reset = () => {
    amount.value = ''
    messageText.value = ''
    amountError.value = null
    submitError.value = null
    sending.value = false
    undelivered.value = null
  }

  const onCancel = () => {
    if (sending.value) return
    // Деньги уже ушли — родитель должен узнать txid даже при отказе от повтора.
    if (undelivered.value) emit('sent', undelivered.value.txid)
    reset()
    emit('close')
  }

  const onSubmit = async () => {
    if (sending.value) return
    if (!canSubmit.value || undelivered.value) return
    if (store.getDirectPartnerAddress(props.chatId) !== props.toAddress) {
      submitError.value = t('messenger.chatNotReady')
      return
    }
    sending.value = true
    submitError.value = null
    try {
      const txid = await store.sendPkoin(
        props.chatId,
        numericAmount.value,
        messageText.value.trim() || undefined
      )
      if (txid) {
        emit('sent', txid)
        reset()
        emit('close')
      } else {
        submitError.value = t('messenger.transactionFailed')
      }
    } catch (e) {
      if (e instanceof PkoinMessageDeliveryError) {
        undelivered.value = { txid: e.txid, payload: e.payload }
        submitError.value = t('messenger.pkoinSentMessageFailed', { txid: e.txid.slice(0, 12) })
      } else {
        submitError.value = userErrorText(e, t('messenger.sendError'))
      }
    } finally {
      sending.value = false
    }
  }

  const onRetryMessage = async () => {
    if (sending.value || !undelivered.value) return
    sending.value = true
    submitError.value = null
    const { txid, payload } = undelivered.value
    try {
      await store.sendPkoinMessage(props.chatId, payload)
      emit('sent', txid)
      reset()
      emit('close')
    } catch (e) {
      submitError.value = t('messenger.pkoinSentMessageFailed', { txid: txid.slice(0, 12) })
      console.error('[PkoinTransfer] retry message failed:', e)
    } finally {
      sending.value = false
    }
  }

  watch(
    () => props.open,
    (isOpen) => {
      if (isOpen) {
        nextTick(() => amountInputRef.value?.focus())
      }
    }
  )
  return {
    amount,
    messageText,
    amountError,
    submitError,
    sending,
    setAmountInputRef,
    canSubmit,
    onAmountInput,
    undelivered,
    onCancel,
    onSubmit,
    onRetryMessage,
  }
}
