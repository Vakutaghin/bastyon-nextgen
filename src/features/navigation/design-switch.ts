import { computed, inject, type InjectionKey } from 'vue'
import { useI18n } from 'vue-i18n'

export const designSwitchKey: InjectionKey<{
  target: 'Orbit' | 'Classic'
  request: () => void
}> = Symbol('design-switch')

export function useDesignSwitch() {
  const { t } = useI18n()
  const design = inject(designSwitchKey, null)
  const label = computed(() => (design ? t('header.switchDesign', { design: design.target }) : ''))
  return { design, label }
}
