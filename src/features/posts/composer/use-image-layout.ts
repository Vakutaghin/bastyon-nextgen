import { computed, reactive, ref } from 'vue'
import { layoutImageGrid } from '@/helpers/content/image-grid-layout'
import { COMPOSER_IMAGE_DRAG } from '@/features/posts/composer-constants'
import type { ComposerImage } from '@/features/posts/composer/use-post-images'

export interface ImageLayoutProps {
  images: ComposerImage[]
  full: boolean
  /** Идёт публикация: картинки уже грузятся, набор не меняется. */
  disabled?: boolean
}
export interface ImageLayoutEvents {
  (e: 'add', files: File[]): void
  (e: 'remove', id: string): void
  (e: 'move', id: string, to: number): void
  (e: 'rotate', id: string): void
  (e: 'edit', payload: { id: string; base64: string }): void
}
export function useImageLayout(props: ImageLayoutProps, emit: ImageLayoutEvents) {
  const dragover = ref(false)

  // ── Раскладка ──────────────────────────────────────────────────────────

  /**
   * Пропорции по id: картинка своя, data-URL. Ключ — id вместе с адресом:
   * поворот и кадрирование дают новый адрес и новые пропорции.
   */
  const ratios = reactive(new Map<string, { src: string; ratio: number }>())

  function onImageLoad(event: Event, img: ComposerImage): void {
    const el = event.target as HTMLImageElement | null
    if (!el?.naturalWidth || !el.naturalHeight) return
    ratios.set(img.id, { src: img.base64, ratio: el.naturalWidth / el.naturalHeight })
  }

  const ratioOf = (img: ComposerImage): number | undefined => {
    const known = ratios.get(img.id)
    return known && known.src === img.base64 ? known.ratio : undefined
  }

  const layout = computed(() => layoutImageGrid(props.images.map(ratioOf)))
  const cells = computed(() =>
    layout.value.tiles.map((tile, i) => ({ tile, img: props.images[i]! })).filter((c) => c.img)
  )

  // ── Порядок перетаскиванием ────────────────────────────────────────────

  const canReorder = computed<boolean>(() => !props.disabled && props.images.length > 1)
  const dragId = ref<string | null>(null)
  const dropIndex = ref<number | null>(null)

  const ownDrag = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes(COMPOSER_IMAGE_DRAG)

  function onTileDragStart(e: DragEvent, id: string): void {
    if (!canReorder.value || !e.dataTransfer) {
      e.preventDefault()
      return
    }
    dragId.value = id
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData(COMPOSER_IMAGE_DRAG, id)
  }

  function onTileDragOver(e: DragEvent, idx: number): void {
    if (!ownDrag(e) || !dragId.value || props.disabled) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    dropIndex.value = idx
  }

  function onTileDragLeave(idx: number): void {
    if (dropIndex.value === idx) dropIndex.value = null
  }

  function onTileDrop(e: DragEvent, idx: number): void {
    if (!ownDrag(e)) return
    // Своя картинка — только смена порядка, до поля поста бросок не доходит.
    e.preventDefault()
    e.stopPropagation()
    const id = dragId.value ?? e.dataTransfer?.getData(COMPOSER_IMAGE_DRAG)
    if (id && !props.disabled) emit('move', id, idx)
    onDragEnd()
  }

  function onDragEnd(): void {
    dragId.value = null
    dropIndex.value = null
  }

  // ── Добавить ───────────────────────────────────────────────────────────

  /** Плитка «Добавить» принимает только файлы снаружи и не во время публикации. */
  function onAddDragOver(e: DragEvent): void {
    if (props.disabled || ownDrag(e) || !e.dataTransfer?.types.includes('Files')) return
    e.preventDefault()
    dragover.value = true
  }

  // Редактор (crop/фильтры/поворот) — модалка по конкретной картинке.
  const editingId = ref<string | null>(null)
  const editingBase64 = ref<string>('')

  const openEditor = (img: ComposerImage): void => {
    editingId.value = img.id
    editingBase64.value = img.base64
  }

  const onEditApply = (base64: string): void => {
    if (editingId.value) emit('edit', { id: editingId.value, base64 })
    editingId.value = null
  }

  const onChange = (e: Event): void => {
    const input = e.target as HTMLInputElement
    if (input.files?.length) emit('add', Array.from(input.files))
    input.value = '' // позволяем повторно выбрать тот же файл
  }

  /**
   * Бросок на «Добавить». `.stop`: иначе его ловило ещё и поле поста, и файл
   * с диска добавлялся дважды.
   */
  const onDrop = (e: DragEvent): void => {
    dragover.value = false
    // Перетаскивание кнопкой не заблокировать — проверяем сами.
    if (props.disabled || ownDrag(e)) return
    const files = Array.from(e.dataTransfer?.files ?? []).filter((f) => f.type.startsWith('image/'))
    if (files.length) emit('add', files)
  }

  return {
    editingId,
    editingBase64,
    onEditApply,
    layout,
    cells,
    canReorder,
    dragId,
    dropIndex,
    dragover,
    onDragEnd,
    onTileDragStart,
    onTileDragOver,
    onTileDragLeave,
    onTileDrop,
    onImageLoad,
    openEditor,
    onAddDragOver,
    onChange,
    onDrop,
  }
}
