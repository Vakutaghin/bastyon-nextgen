import { createPinia, setActivePinia } from 'pinia'
import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { useMicrophoneActivityStore } from '@/stores/microphone-activity-store'
import { useMeshVoice } from './use-mesh-voice'

afterEach(() => vi.unstubAllGlobals())
it('prevents LXMF capture during a call and stops late tracks after cancellation', async () => {
  setActivePinia(createPinia())
  const mic = useMicrophoneActivityStore()
  let allow!: (stream: unknown) => void
  const getUserMedia = vi.fn(
    () =>
      new Promise((resolve) => {
        allow = resolve
      })
  )
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('MediaRecorder', { isTypeSupported: () => true })
  const onRecorded = vi.fn()
  let voice!: ReturnType<typeof useMeshVoice>
  const w = mount({
    setup: () => {
      voice = useMeshVoice({ onRecorded, onError: vi.fn() })
    },
    template: '<div/>',
  })
  mic.call = true
  await voice.start()
  expect(getUserMedia).not.toHaveBeenCalled()
  mic.call = false
  const pending = voice.start()
  expect(mic.recording).toBe(true)
  w.unmount()
  expect(mic.recording).toBe(false)
  const stop = vi.fn()
  allow({ getTracks: () => [{ stop }] })
  await pending
  expect(stop).toHaveBeenCalledOnce()
  expect(onRecorded).not.toHaveBeenCalled()
})
