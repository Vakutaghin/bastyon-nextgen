import { defineComponent, h, nextTick, shallowRef } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { useCallPlayer } from './use-call-player'

afterEach(() => vi.restoreAllMocks())

it('returns an active conversation to system output when the selected headset disappears', async () => {
  const stream = shallowRef<MediaStream | null>(null)
  const devices = Object.assign(new EventTarget(), {
    enumerateDevices: vi.fn(async () => [{ kind: 'audiooutput', deviceId: 'headset' }]),
  })
  const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: devices })
  let player!: ReturnType<typeof useCallPlayer>
  const wrapper = mount(
    defineComponent({
      setup() {
        player = useCallPlayer(stream)
        return () => h('audio', { ref: 'callAudio' })
      },
    })
  )
  try {
    const audio = wrapper.get('audio').element
    const play = vi.spyOn(audio, 'play').mockResolvedValue()
    let sink = ''
    Object.defineProperty(audio, 'sinkId', { get: () => sink })
    const setSinkId = vi.fn(async (id: string) => {
      sink = id
    })
    Object.defineProperty(audio, 'setSinkId', { value: setSinkId })
    stream.value = new MediaStream()
    await flushPromises()
    await player.selectOutput('headset')
    expect(player.output.value).toBe('headset')
    devices.enumerateDevices.mockResolvedValue([])
    devices.dispatchEvent(new Event('devicechange'))
    await flushPromises()
    expect(setSinkId).toHaveBeenLastCalledWith('')
    expect(audio.srcObject).toBe(stream.value)
    expect(player.output.value).toBe('')
    play.mockRejectedValueOnce(new Error('Autoplay blocked'))
    window.dispatchEvent(new Event('pageshow'))
    await flushPromises()
    expect(player.blocked.value).toBe(true)
    await player.play()
    expect(player.blocked.value).toBe(false)
    stream.value = null
    await nextTick()
    devices.dispatchEvent(new Event('devicechange'))
    expect(audio.srcObject).toBeNull()
    expect(devices.enumerateDevices).toHaveBeenCalledTimes(2)
  } finally {
    wrapper.unmount()
    if (original) Object.defineProperty(navigator, 'mediaDevices', original)
    else Reflect.deleteProperty(navigator, 'mediaDevices')
  }
})
