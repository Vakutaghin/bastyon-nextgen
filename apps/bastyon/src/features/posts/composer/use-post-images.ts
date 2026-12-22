/**
 * Локальное состояние картинок композера: File → ресайз → base64-превью.
 * Сама загрузка (base64 → URL) происходит в use-post-composer на этапе публикации.
 */

import { computed, ref, getCurrentScope, onScopeDispose } from 'vue'

import { appToast } from '@/services/toast/app-toast'
import { fileToBase64, resizeImageBase64 } from '@/helpers/common/resize-image'
import { t } from '@/i18n'

import { MAX_IMAGES, MAX_IMAGE_SIZE_BYTES } from '@/features/posts/composer-constants'
import { rotateBase64 } from './image-transform'

export interface ComposerImage {
  id: string
  /** Ресайзнутый data-URL (превью и источник для загрузки). */
  base64: string
}

let seq = 0
const nextId = (): string => `img-${(seq += 1)}`

/** Повороты картинки: от чего и на сколько четвертей оборота. */
interface Turns {
  source: string
  quarters: number
}

export function usePostImages() {
  const images = ref<ComposerImage[]>([])
  // Очистка отменяет результат уже начатого чтения/поворота.
  let generation = 0
  const processing = ref(0)
  const busy = computed(() => processing.value > 0)
  function invalidate() {
    generation++
    processing.value = 0
  }
  if (getCurrentScope()) onScopeDispose(invalidate)

  /**
   * Поворот считается от картинки до первого поворота, а не от уже повёрнутой:
   * каждое перекодирование JPEG теряет качество, а четыре нажатия давали бы
   * четыре круга потерь. Правка в редакторе начинает отсчёт заново.
   */
  const turns = new Map<string, Turns>()

  const full = computed(() => images.value.length >= MAX_IMAGES)
  const base64List = computed(() => images.value.map((i) => i.base64))

  /** Добавляет файлы (с диалога/paste/drop): фильтр по типу/размеру, ресайз, лимит. */
  const addFiles = async (files: FileList | File[]): Promise<void> => {
    const batch = generation
    processing.value++
    try {
      for (const file of Array.from(files)) {
        if (batch !== generation) return
        if (images.value.length >= MAX_IMAGES) {
          appToast.error({ message: t('postComposer.tooManyImages', { max: MAX_IMAGES }) })
          break
        }
        if (!file.type.startsWith('image/')) continue
        if (file.size > MAX_IMAGE_SIZE_BYTES) {
          appToast.error({ message: t('postComposer.imageTooLarge') })
          continue
        }
        try {
          const base64 = await fileToBase64(file)
          if (batch !== generation) return
          const resized = await resizeImageBase64(base64)
          if (batch !== generation) return
          if (full.value) {
            appToast.error({ message: t('postComposer.tooManyImages', { max: MAX_IMAGES }) })
            break
          }
          images.value.push({ id: nextId(), base64: resized })
        } catch (e) {
          if (batch !== generation) return
          console.warn('[post-composer] image processing failed', e)
          appToast.error({ message: t('postComposer.imageReadError') })
        }
      }
    } finally {
      if (batch === generation) processing.value--
    }
  }

  const remove = (id: string): void => {
    turns.delete(id)
    images.value = images.value.filter((i) => i.id !== id)
  }

  /** Поворот картинки на 90° по часовой стрелке (canvas, локально). */
  const rotate = async (id: string): Promise<void> => {
    const img = images.value.find((i) => i.id === id)
    if (!img) return
    const batch = generation
    processing.value++
    const state = turns.get(id) ?? { source: img.base64, quarters: 0 }
    // Счёт — до ожидания: быстрые нажатия подряд не теряют поворотов.
    const quarters = (state.quarters + 1) % 4
    turns.set(id, { source: state.source, quarters })
    try {
      // Полный оборот — исходник как был, без перекодирования.
      const rotated = await rotateBase64(state.source, quarters * 90)
      if (batch !== generation) return
      // Пока поворачивалось, нажали ещё раз или открыли редактор — этот кадр устарел.
      const now = turns.get(id)
      if (now?.source !== state.source || now.quarters !== quarters) return
      images.value = images.value.map((i) => (i.id === id ? { ...i, base64: rotated } : i))
    } catch (e) {
      if (batch !== generation) return
      // Картинка не повернулась — и счёт назад, иначе следующий поворот перескочит.
      const now = turns.get(id)
      if (now?.source === state.source && now.quarters === quarters) turns.set(id, state)
      console.warn('[post-composer] image rotate failed', e)
      appToast.error({ message: t('postComposer.imageReadError') })
    } finally {
      if (batch === generation) processing.value--
    }
  }

  /** Переставляет картинку на место `to`: первая в посте получает больше места. */
  const move = (id: string, to: number): void => {
    const from = images.value.findIndex((i) => i.id === id)
    if (from < 0 || to < 0 || to >= images.value.length || from === to) return
    const next = [...images.value]
    const [item] = next.splice(from, 1)
    if (item) next.splice(to, 0, item)
    images.value = next
  }

  /** Заменяет base64 картинки (результат редактора crop/фильтры). */
  const replace = (id: string, base64: string): void => {
    turns.delete(id)
    images.value = images.value.map((i) => (i.id === id ? { ...i, base64 } : i))
  }

  const clear = (): void => {
    invalidate()
    turns.clear()
    images.value = []
  }

  /** Заполняет список готовыми URL (для префилла при редактировании). */
  const setFromUrls = (urls: string[]): void => {
    invalidate()
    turns.clear()
    images.value = urls.map((url) => ({ id: nextId(), base64: url }))
  }

  return {
    images,
    busy,
    full,
    base64List,
    addFiles,
    remove,
    move,
    rotate,
    replace,
    clear,
    setFromUrls,
  }
}
