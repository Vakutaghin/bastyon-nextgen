import { useAuthStore } from '@/blockchain/store/auth-store'
import { MIN_DURATION } from '@/services/media/audio-positions'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { isMeshTransport, type Message } from '@/features/messenger/types'
import { useMessengerStore } from '@/features/messenger/store'
import { localMediaBlob } from '@/features/messenger/services/local-media'
import { learnWave, learnedWave } from '@/features/messenger/services/voice-cache'
import { nextVoiceRate, voiceRate } from '@/features/messenger/services/voice-rate'
import {
  decodeVoice,
  hasWaveformShape,
  waveformBars,
  waveformFromInfo,
} from '@/features/messenger/lib/voice-waveform'
import { useCanvasWaveform } from '@/features/messenger/room/use-canvas-waveform'
import { useAudioPlayback } from '@/features/messenger/room/use-audio-playback'
import { bcp47 } from '@/i18n'
const BAR_COUNT = 64
export function useVoicePlayer(props: { message: Message }) {
  const store = useMessengerStore()
  const { locale } = useI18n()

  /** «1,5×» — дробь по языку интерфейса. */
  const rateLabel = computed<string>(
    () => `${voiceRate.value.toLocaleString(bcp47(String(locale.value)))}×`
  )

  // === Волна: из события, без скачивания звука ===
  // Волна в событии (Forta Chat, NextGen) — сразу; зашифрованная — по ключу
  // файла, тоже без скачивания; узнанная в этом сеансе — из памяти. Нет нигде
  // (прежний Bastyon) — ровная линия, пока звук не появится: свой — с
  // устройства, чужой — когда его скачали для прослушивания.
  let hasWave = false

  function showWave(samples: number[]): void {
    hasWave = true
    waveform.setBars(waveformBars(samples, BAR_COUNT))
  }

  /** Звук на руках — волна и длительность по нему, если волны не было. */
  async function learnFromAudio(blob: Blob): Promise<number | null> {
    // Декодирование целой аудиокниги в PCM ради формы волны может занять гигабайты.
    if ((props.message.info?.duration ?? 0) >= MIN_DURATION * 1000 || blob.size > 8 * 1024 * 1024)
      return null
    const decoded = await decodeVoice(blob)
    if (!decoded) return null
    if (!hasWave && hasWaveformShape(decoded.samples)) {
      learnWave(props.message.id, decoded.samples)
      showWave(decoded.samples)
    }
    return decoded.duration
  }

  // === Playback ===
  const playback = useAudioPlayback({
    owner: useAuthStore().getUserAddress || undefined,
    message: props.message,
    onAudio: learnFromAudio,
    decryptAudioData: (blob, message) => store.decryptAudioData(blob, message),
  })

  const {
    isPlaying,
    duration,
    currentTime,
    isLoading,
    hasError,
    showsPosition,
    togglePlay,
    seekAt,
  } = playback

  // === Waveform (2D-canvas; WebGL-контекст на каждое сообщение не тянем, N20) ===
  const waveform = useCanvasWaveform({
    barCount: BAR_COUNT,
    currentTime,
    duration,
  })
  const container = waveform.container

  // Голосовое Matrix, пока грузится на сервер. Не ушедшее — запись на
  // устройстве, её можно прослушать (раньше оно крутилось вечно). Голосовое
  // mesh-сети — уже у нас (blob), его можно слушать в любом статусе доставки.
  const isBlocked = computed<boolean>(
    () => !isMeshTransport(props.message.transport) && props.message.status === 'sending'
  )

  function clock(total: number): string {
    const h = Math.floor(total / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = total % 60
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    }
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  // Как в Telegram: до прослушивания — длительность, с первого нажатия — где
  // играет или где остановили. Длительность округляем (запись на 4,98 с — «0:05»),
  // позицию — вниз, как идут часы. Пока длительность не известна (событие
  // прежнего Bastyon без неё, звук ещё не скачан) — пусто, а не «0:00».
  const timeLabel = computed<string>(() => {
    if (showsPosition.value) return clock(Math.floor(currentTime.value))
    if (duration.value <= 0) return ''
    return clock(Math.max(1, Math.round(duration.value)))
  })

  function onSeekByClick(evt: MouseEvent): void {
    const dom = container.value
    const el =
      dom instanceof HTMLElement
        ? dom
        : (dom && '$el' in dom ? dom.$el : null) instanceof HTMLElement
          ? (dom as { $el: HTMLElement }).$el
          : null
    if (!el) return

    const rect = el.getBoundingClientRect()
    let x = evt.clientX - rect.left
    if (x < 0) x = 0
    if (x > rect.width) x = rect.width

    const ratio = rect.width > 0 ? x / rect.width : 0
    seekAt(ratio)
  }

  onMounted(() => {
    const { message } = props
    const known = waveformFromInfo(message.info) ?? learnedWave(message.id)
    if (known) {
      showWave(known)
      return
    }
    if (typeof message.info?.waveformEncrypted === 'string' && message.info.secrets) {
      void store.decryptVoiceWaveform(message).then((samples) => {
        if (!samples || hasWave || !hasWaveformShape(samples)) return
        learnWave(message.id, samples)
        showWave(samples)
      })
      return
    }
    // Своё (отправляется, не ушло) и голосовое mesh-сети — звук уже на
    // устройстве: готовим сразу, сеть не нужна (волна и длительность — по нему).
    // Do not start a decoder for every Codec2 attachment when opening history.
    if (
      message.url &&
      !message.info?.mimetype?.startsWith('audio/x-codec2;') &&
      localMediaBlob(message.url)
    )
      void playback.load()
  })
  return {
    duration,
    currentTime,
    seekTime: (seconds: number) => {
      if (duration.value > 0) seekAt(seconds / duration.value)
    },
    isPlaying,
    isLoading,
    hasError,
    showsPosition,
    togglePlay,
    container,
    isBlocked,
    rateLabel,
    timeLabel,
    onSeekByClick,
    nextVoiceRate,
  }
}
