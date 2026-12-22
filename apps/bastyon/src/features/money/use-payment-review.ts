import { onScopeDispose, ref, shallowRef } from 'vue'
import { useAuthStore } from '@/blockchain/store/auth-store'
import type { PaymentQuote, PaymentReview } from '@/blockchain/core/transactions/payment-review'

export function usePaymentReview() {
  const auth = useAuthStore()
  const quote = shallowRef<PaymentQuote>()
  const checked = ref(false)
  let finish: ((answer: boolean) => void) | undefined
  let disposed = false

  function resolve(answer: boolean) {
    if (answer && quote.value?.previous && !checked.value) return
    finish?.(answer)
    finish = undefined
    quote.value = undefined
    checked.value = false
  }

  function review(valid: () => boolean): PaymentReview {
    const sender = auth.getUserAddress
    const key = auth.getKeyPair
    return {
      current: () =>
        !disposed &&
        !!sender &&
        !!key &&
        auth.getUserAddress === sender &&
        auth.getKeyPair === key &&
        auth.isUserAuthenticated &&
        valid(),
      confirm: (details) =>
        new Promise<boolean>((done) => {
          resolve(false)
          finish = done
          quote.value = details
        }),
    }
  }
  onScopeDispose(() => {
    disposed = true
    resolve(false)
  })
  return { quote, checked, resolve, review }
}
