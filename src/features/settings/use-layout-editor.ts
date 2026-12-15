import { useTemplateRef, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { LayoutEntry } from '@/stores/header-layout'
export function useLayoutEditor(
  props: {
    entries: LayoutEntry[]
    items: Record<string, { label?: string; labelKey?: string }>
    reasonOf: (id: string) => string | null
    noteOf?: (id: string) => string | null
  },
  emit: (event: 'move', from: number, to: number) => void
) {
  // Список-конструктор: порядок — перетаскиванием за ручку (мышью и пальцем,
  // pointer-события) или стрелками на ручке, видимость — переключателем.
  // Пункт, которого здесь нет, виден с причиной, выключен и не включается
  // (сохранённый выбор не теряется);
  // закреплённый не выключается.

  const { t } = useI18n()
  const hintId = useId()

  function labelOf(id: string): string {
    const meta = props.items[id]!
    return meta.label ?? t(meta.labelKey!)
  }

  function noteFor(id: string): string {
    const key = props.reasonOf(id) ?? props.noteOf?.(id) ?? null
    return key ? t(key) : ''
  }

  // --- Перетаскивание ---
  const listRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('listRef')
  const dragIndex = ref<number | null>(null)
  /** Ход уже отправлен, а строки ещё не перерисованы: следующий — после отрисовки. */
  let settling = false

  function listEl(): HTMLElement | null {
    const r = listRef.value
    return r instanceof HTMLElement ? r : (r?.$el ?? null)
  }

  /**
   * Движение слушаем на окне, а не на ручке: строка при перестановке переезжает
   * в DOM, и захват указателя на ней сбросился бы посреди перетаскивания.
   */
  function onPointerDown(event: PointerEvent, index: number): void {
    if (event.button !== 0) return
    event.preventDefault()
    dragIndex.value = index
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
  }

  /**
   * Место под указателем — сколько других строк выше него серединой. Строка
   * перескакивает туда сразу: что получится, видно по ходу движения.
   */
  function onPointerMove(event: PointerEvent): void {
    const from = dragIndex.value
    const list = listEl()
    if (from === null || !list || settling) return
    const rows = Array.from(list.children) as HTMLElement[]
    let to = 0
    rows.forEach((row, i) => {
      if (i === from) return
      const rect = row.getBoundingClientRect()
      if (rect.top + rect.height / 2 < event.clientY) to++
    })
    if (to === from) return
    settling = true
    emit('move', from, to)
    dragIndex.value = to
    void nextTick(() => {
      settling = false
    })
  }

  function onPointerUp(): void {
    dragIndex.value = null
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
  }

  onBeforeUnmount(onPointerUp)

  // --- Клавиатура ---
  const announcement = ref('')

  function onHandleKey(event: KeyboardEvent, index: number): void {
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!step) return
    event.preventDefault()
    const to = index + step
    if (to < 0 || to >= props.entries.length) return
    const id = props.entries[index]!.id
    emit('move', index, to)
    announcement.value = t('settings.layout.moved', {
      name: labelOf(id),
      pos: to + 1,
      total: props.entries.length,
    })
    // Строка переехала — фокус остаётся на её ручке, можно жать дальше.
    void nextTick(() => {
      const handle = listEl()?.querySelector<HTMLElement>(`[data-layout-id="${id}"] button`)
      handle?.focus()
    })
  }
  return {
    t,
    hintId,
    labelOf,
    noteFor,
    dragIndex,
    onPointerDown,
    announcement,
    onHandleKey,
  }
}
