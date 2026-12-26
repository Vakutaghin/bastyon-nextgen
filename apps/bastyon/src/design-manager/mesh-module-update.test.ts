import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeAll, expect, it, vi } from 'vitest'
import { i18n, setI18nLocale } from '@/i18n'
import { useMeshModuleStore } from '@/stores/mesh-module-store'
import Orbit from '@/designs/orbit/settings/mesh-module-section.vue'
import Classic from '@/pages/settings-page/tabs/mesh-module-section.vue'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@/helpers/common/runtime-environment', () => ({ isTauri: () => true }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))
vi.mock('@/designs/orbit/settings/use-question', () => ({ useQuestion: () => vi.fn() }))

beforeAll(async () => {
  await setI18nLocale('ru')
})

it.each(['Classic', 'Orbit'])(
  '%s keeps the installed module available after a failed probe',
  async (design) => {
    setActivePinia(createPinia())
    let current = false
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === 'mesh_module_status')
        return { supported: true, installed: true, current, size: 2_300_000 }
      if (cmd === 'mesh_module_install') current = true
    })
    const wrapper = mount(design === 'Orbit' ? Orbit : Classic, {
      props: { page: true },
      global: {
        plugins: [i18n],
        provide: { theme: {} },
        stubs: { HelpLink: true, ModuleInfo: true },
      },
    })
    try {
      const store = useMeshModuleStore()
      await vi.waitFor(() => expect(wrapper.text()).toContain('Обновить'))
      invoke.mockRejectedValueOnce('mesh_module_outdated: protocol 99')
      await wrapper.get('button').trigger('click')
      await vi.waitFor(() =>
        expect(wrapper.get('[role=alert]').text()).toContain('не прошел проверку запуска')
      )
      expect(store.ready).toBe(true)
      await wrapper.get('button').trigger('click')
      await vi.waitFor(() => expect(store.current).toBe(true))
      expect(wrapper.find('[role=alert]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
    }
  }
)
