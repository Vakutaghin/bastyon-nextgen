import { describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useRoutedDraft } from './use-routed-draft'
const h = vi.hoisted(() => ({
  activeChatId: 'room',
  activeMeshRoute: { net: 'lxmf', viaMesh: false, meshId: 'mesh:lx:1:u:2' },
}))
vi.mock('../store', () => ({ useMessengerStore: () => h }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/features/navigation/reload-guard', () => ({ preventReloadWhile: vi.fn() }))
vi.mock('./use-mesh-voice', () => ({
  useMeshVoice: () => ({
    busy: ref(false),
    format: ref('opus'),
    encoding: ref(false),
    recording: ref(false),
    cancel: vi.fn(),
  }),
}))
vi.mock('@/services/toast/app-toast', () => ({ appToast: { error: vi.fn() } }))
vi.mock('@/mesh/media', () => ({ meshAttachments: vi.fn() }))
describe('online Matrix attachments', () => {
  it.each(['lxmf', 'meshtastic', 'meshcore'])(
    'leaves paste, drop and picker to Matrix with %s standby',
    async (net) => {
      h.activeMeshRoute.net = net
      let draft!: ReturnType<typeof useRoutedDraft>
      const wrapper = mount({
        setup() {
          draft = useRoutedDraft(() => h.activeChatId, ref(''), ref(''), vi.fn())
          return () => null
        },
      })
      const files = [new File(['test'], 'test.txt')]
      expect(await draft.stage(files)).toBe(false)
      expect(await draft.stage(files, true)).toBe(false)
      draft.picking()
      expect(await draft.stage(files, false, true)).toBe(false)
      expect(draft.pending).toBe(false)
      wrapper.unmount()
    }
  )
})

it('pins the selected voice format during LXMF capture and resets it in a new room', () => {
  const room = ref('room')
  h.activeMeshRoute.net = 'lxmf'
  h.activeMeshRoute.viaMesh = true
  let draft!: ReturnType<typeof useRoutedDraft>
  const wrapper = mount({
    setup() {
      draft = useRoutedDraft(() => room.value, ref(''), ref(''), vi.fn())
      return () => null
    },
  })
  try {
    expect(draft.options.net).toBe('lxmf')
    draft.selectFormat(700)
    draft.voice.recording = true
    draft.selectFormat(2400)
    expect(draft.voice.format).toBe(700)
    room.value = 'another'
    expect(draft.voice.format).toBe('opus')
    expect(draft.voice.cancel).toHaveBeenCalledOnce()
  } finally {
    wrapper.unmount()
    h.activeMeshRoute.viaMesh = false
  }
})
