import { shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import { useAuthStore } from '@/blockchain/store/auth-store'
import type { DialogOptions } from '@/services/dialog-types'
import { useTopAccounts } from '@/features/top-accounts/use-top-accounts'

// При возврате из профиля восстанавливаем достаточно строк до того, как
// роутер вернет прокрутку. Фильтр остается в памяти вкладки.
interface Snapshot {
  position: number
  epoch: number
  limit: number
  query: string
}
const previous = new WeakMap<object, Snapshot>()

export function useTopPage() {
  const auth = useAuthStore()
  const { history } = useRouter().options
  const position = Number(history.state.position)
  const epoch = auth.accountEpoch
  const saved = previous.get(auth)
  const initial =
    history.state.forward && saved?.position === position && saved.epoch === epoch
      ? saved
      : undefined
  const question = shallowRef<DialogOptions>()
  const list = useTopAccounts((options) => {
    question.value = options
  }, initial)
  watch(list.myAddress, () => {
    question.value = undefined
  })
  onBeforeRouteLeave(() => {
    previous.set(auth, { position, epoch, query: list.query.value, limit: list.limit.value })
  })
  return { ...list, question }
}
