import { useTemplateRef, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  rotateBase64,
  applyCropFilter,
  type CropPercent,
} from '@/features/posts/composer/image-transform'

export interface ImageEditorProps {
  open: boolean
  image: string
  initialCrop?: boolean
}
export interface ImageEditorEvents {
  (e: 'apply', base64: string): void
  (e: 'close'): void
}
export function useImageEditor(props: ImageEditorProps, emit: ImageEditorEvents) {
  const working = ref<string>(props.image)
  const filterCss = ref<string>('none')
  const cropEnabled = ref<boolean>(false)
  const crop = ref<CropPercent>({ x: 10, y: 10, w: 80, h: 80 })
  const busy = ref(false)
  const stageRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('stageRef')
  const cropBoxRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('cropBoxRef')

  // Сброс состояния при каждом открытии.
  watch(
    () => [props.open, props.image],
    () => {
      if (props.open) {
        working.value = props.image
        filterCss.value = 'none'
        cropEnabled.value = !!props.initialCrop
        crop.value = { x: 10, y: 10, w: 80, h: 80 }
        if (cropEnabled.value) void nextTick(syncCropBox)
      }
    },
    { immediate: true }
  )

  // Позицию crop-бокса пишем напрямую в DOM (без :style/styled-prop): на драге это
  // исключает генерацию класса на каждый кадр и не плодит inline-стили.
  function cropBoxEl(): HTMLElement | null {
    const r = cropBoxRef.value
    if (!r) return null
    return r instanceof HTMLElement ? r : (r.$el ?? null)
  }
  function syncCropBox(): void {
    const el = cropBoxEl()
    if (!el) return
    el.style.left = `${crop.value.x}%`
    el.style.top = `${crop.value.y}%`
    el.style.width = `${crop.value.w}%`
    el.style.height = `${crop.value.h}%`
  }

  function toggleCrop(): void {
    cropEnabled.value = !cropEnabled.value
    if (cropEnabled.value) void nextTick(syncCropBox)
  }

  async function rotate(deg: number): Promise<void> {
    try {
      working.value = await rotateBase64(working.value, deg)
    } catch {
      /* noop */
    }
  }

  // ── Перетаскивание/ресайз бокса кропа (координаты в % от показанного изображения) ──
  function stageEl(): HTMLElement | null {
    const r = stageRef.value
    if (!r) return null
    return r instanceof HTMLElement ? r : (r.$el ?? null)
  }

  let mode: 'move' | 'resize' | null = null
  let startX = 0
  let startY = 0
  let startCrop: CropPercent = { x: 0, y: 0, w: 0, h: 0 }

  const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v))

  function startMove(e: PointerEvent): void {
    beginDrag('move', e)
  }
  function startResize(e: PointerEvent): void {
    beginDrag('resize', e)
  }
  function beginDrag(m: 'move' | 'resize', e: PointerEvent): void {
    mode = m
    startX = e.clientX
    startY = e.clientY
    startCrop = { ...crop.value }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
  }
  function onMove(e: PointerEvent): void {
    if (!mode) return
    const el = stageEl()
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const dx = ((e.clientX - startX) / rect.width) * 100
    const dy = ((e.clientY - startY) / rect.height) * 100
    if (mode === 'move') {
      crop.value = {
        ...crop.value,
        x: clamp(startCrop.x + dx, 0, 100 - startCrop.w),
        y: clamp(startCrop.y + dy, 0, 100 - startCrop.h),
      }
    } else {
      crop.value = {
        ...crop.value,
        w: clamp(startCrop.w + dx, 10, 100 - startCrop.x),
        h: clamp(startCrop.h + dy, 10, 100 - startCrop.y),
      }
    }
    syncCropBox()
  }
  function endDrag(): void {
    mode = null
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', endDrag)
    window.removeEventListener('pointercancel', endDrag)
  }
  onBeforeUnmount(endDrag)

  async function apply(): Promise<void> {
    busy.value = true
    try {
      const result = await applyCropFilter(
        working.value,
        cropEnabled.value ? crop.value : null,
        filterCss.value
      )
      emit('apply', result)
    } catch {
      emit('apply', working.value)
    } finally {
      busy.value = false
    }
  }

  return {
    working,
    filterCss,
    cropEnabled,
    busy,
    toggleCrop,
    rotate,
    startMove,
    startResize,
    apply,
  }
}
