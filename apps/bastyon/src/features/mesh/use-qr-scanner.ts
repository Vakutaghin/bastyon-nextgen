import { useTemplateRef, ref, onBeforeUnmount, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { canOpenAppSettings, isAccessDenied, openAppSettings } from '@/helpers/common/app-settings'
import { readQRCode, decodeQRFromImageData } from '@/blockchain/utils/qr-code'

export function useQrScanner(emit: (event: 'decoded', text: string) => void) {
  const { t } = useI18n()

  const fileInputRef = ref<HTMLInputElement | null>(null)
  // SC_QrVideo — styled-обёртка (vue3-styled-components), а не нативный <video>,
  // поэтому template-ref указывает на инстанс компонента. Реальный DOM-узел берём
  // через getVideoEl(); иначе video.play()/pause() падают «is not a function».
  const videoRef = useTemplateRef<HTMLVideoElement | ComponentPublicInstance>('videoRef')
  const cameraActive = ref(false)
  const busy = ref(false)
  const errorMessage = ref<string | null>(null)
  const cameraDenied = ref(false)

  function getVideoEl(): HTMLVideoElement | null {
    const v = videoRef.value
    if (!v) return null
    const el = v instanceof HTMLVideoElement ? v : (v.$el as HTMLElement | undefined)
    return el instanceof HTMLVideoElement ? el : null
  }

  let stream: MediaStream | null = null
  let rafId: number | null = null
  let scanCanvas: HTMLCanvasElement | null = null

  function onDecoded(text: string): void {
    stopCamera()
    errorMessage.value = null
    emit('decoded', text)
  }

  async function handleFileChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    // Сбрасываем значение, чтобы повторный выбор того же файла снова триггерил change.
    input.value = ''
    if (!file) return

    errorMessage.value = null
    busy.value = true
    try {
      const text = await readQRCode(file)
      onDecoded(text)
    } catch {
      errorMessage.value = t('auth.qrDecodeError')
    } finally {
      busy.value = false
    }
  }

  async function startCamera(): Promise<void> {
    errorMessage.value = null
    cameraDenied.value = false
    if (!navigator?.mediaDevices?.getUserMedia) {
      errorMessage.value = t('auth.qrCameraUnavailable')
      return
    }
    busy.value = true
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      })
      cameraActive.value = true
      const video = getVideoEl()
      if (!video) {
        stopCamera()
        return
      }
      video.srcObject = stream
      await video.play()
      scanCanvas = document.createElement('canvas')
      rafId = requestAnimationFrame(scanFrame)
    } catch (err) {
      cameraDenied.value = isAccessDenied(err) && canOpenAppSettings()
      errorMessage.value = t(cameraDenied.value ? 'auth.qrCameraDenied' : 'auth.qrCameraError')
      stopCamera()
    } finally {
      busy.value = false
    }
  }

  function scanFrame(): void {
    const video = getVideoEl()
    const canvas = scanCanvas
    if (!cameraActive.value || !video || !canvas) return

    const width = video.videoWidth
    const height = video.videoHeight
    if (width && height) {
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.drawImage(video, 0, 0, width, height)
        try {
          const { data } = ctx.getImageData(0, 0, width, height)
          const text = decodeQRFromImageData(data, width, height)
          if (text) {
            onDecoded(text)
            return
          }
        } catch {
          // getImageData может бросить на «грязном» canvas — игнорируем кадр.
        }
      }
    }
    rafId = requestAnimationFrame(scanFrame)
  }

  function stopCamera(): void {
    cameraActive.value = false
    if (rafId != null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
    if (stream) {
      stream.getTracks().forEach((track) => track.stop())
      stream = null
    }
    const video = getVideoEl()
    if (video) {
      video.pause()
      video.srcObject = null
    }
    scanCanvas = null
  }

  onBeforeUnmount(stopCamera)

  return {
    openAppSettings,
    t,
    fileInputRef,
    cameraActive,
    busy,
    errorMessage,
    cameraDenied,
    handleFileChange,
    startCamera,
    stopCamera,
  }
}
