import { inject, provide, shallowRef, onScopeDispose, type InjectionKey } from 'vue'
import type { DialogOptions } from '@/services/dialog-types'

type Ask = (options: DialogOptions) => void
const key: InjectionKey<Ask> = Symbol('settings-confirmation')
export function provideQuestion() {
  const question = shallowRef<DialogOptions>()
  function cancel() {
    question.value?.onCancel?.()
    question.value = undefined
  }
  provide(key, (options) => {
    cancel()
    question.value = options
  })
  onScopeDispose(cancel)
  return { question, cancel }
}
export function useQuestion() {
  return inject(key)!
}
