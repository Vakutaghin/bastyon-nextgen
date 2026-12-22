import { useTemplateRef, computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { columnPath, labelIndexes, niceTicks, sampleEvenly } from './stats-chart-scale'
export interface ChartPoint {
  /** Положение по X для линии (секунда ролика); у столбиков не нужно. */
  x: number
  /** Подпись точки: дата или время в ролике. */
  label: string
  value: number
}

export interface ChartProps {
  kind: 'columns' | 'line'
  points: ChartPoint[]
  title: string
  columnLabel: string
  valueLabel: string
  formatValue: (value: number) => string
  formatTick: (value: number) => string
  /** Деления оси Y; без них — круглые от нуля до максимума. */
  yTicks?: number[]
  /** Значения дробные (часы просмотра): деления не округляются до целых. */
  fractional?: boolean
}
export function useStatsChart(props: ChartProps) {
  const { t } = useI18n()

  const HEIGHT = 220
  const TOP = 12
  const BOTTOM = 28
  const LEFT = 52
  const RIGHT = 8
  /** Столбик не толще 24 px, между соседними — 2 px фона. */
  const BAR_MAX = 24
  const BAR_GAP = 2
  /** Зазор между точкой и подсказкой. */
  const TIP_GAP = 8
  /** Строк в таблице под линией удержания. */
  const TABLE_ROWS = 12

  const plotRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('plotRef')
  const width = ref(600)
  const active = ref<number | null>(null)
  let observer: ResizeObserver | null = null

  const plotElement = (): HTMLElement | null => {
    const value = plotRef.value
    if (!value) return null
    return value instanceof HTMLElement ? value : ((value.$el as HTMLElement | undefined) ?? null)
  }

  onMounted(() => {
    const element = plotElement()
    if (!element) return
    width.value = element.clientWidth || width.value
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(([entry]) => {
      if (entry) width.value = Math.max(240, Math.round(entry.contentRect.width))
    })
    observer.observe(element)
  })

  onBeforeUnmount(() => observer?.disconnect())

  watch(
    () => props.points,
    () => {
      active.value = null
    },
    { flush: 'sync' }
  )
  const baseline = HEIGHT - BOTTOM
  const maxValue = computed(() => Math.max(0, ...props.points.map((point) => point.value)))
  const ticks = computed(() => props.yTicks ?? niceTicks(maxValue.value, 4, !props.fractional))
  const yMax = computed(() => ticks.value[ticks.value.length - 1] || 1)
  const plotWidth = computed(() => Math.max(1, width.value - LEFT - RIGHT))

  const xMax = computed(() => Math.max(1, ...props.points.map((point) => point.x)))
  const slot = computed(() => plotWidth.value / Math.max(1, props.points.length))
  const barWidth = computed(() => Math.max(1, Math.min(BAR_MAX, slot.value - BAR_GAP)))

  function xOf(index: number): number {
    if (props.kind === 'columns') return LEFT + slot.value * (index + 0.5)
    return LEFT + (plotWidth.value * (props.points[index]?.x ?? 0)) / xMax.value
  }

  function yOf(value: number): number {
    return baseline - ((baseline - TOP) * Math.min(value, yMax.value)) / yMax.value
  }

  const xLabels = computed(() => labelIndexes(props.points.length, plotWidth.value))

  /** Под столбиком подпись по центру; у линии крайние — к краям, чтобы не вылезали. */
  function xAnchor(index: number): 'start' | 'middle' | 'end' {
    if (props.kind === 'columns' || props.points.length < 2) return 'middle'
    if (index === 0) return 'start'
    return index === props.points.length - 1 ? 'end' : 'middle'
  }

  const linePath = computed(() =>
    props.points
      .map((point, index) => `${index ? 'L' : 'M'}${xOf(index)},${yOf(point.value)}`)
      .join(' ')
  )
  const areaPath = computed(() =>
    props.points.length
      ? `${linePath.value} L${xOf(props.points.length - 1)},${baseline} L${xOf(0)},${baseline} Z`
      : ''
  )

  const tableRows = computed(() =>
    props.kind === 'line' ? sampleEvenly(props.points, TABLE_ROWS) : props.points
  )

  const tipRef = useTemplateRef<{ $el?: HTMLElement } | HTMLElement>('tipRef')
  const tipSize = ref({ width: 80, height: 48 })

  /** Подсказка над точкой; нет места — под ней. За края графика не вылезает. */
  const tooltipAt = computed(() => {
    if (active.value === null) return { x: 0, y: 0 }
    const half = tipSize.value.width / 2
    const x = Math.max(half, Math.min(xOf(active.value), width.value - half))
    const point = props.points[active.value]
    const y = point ? yOf(point.value) : baseline
    const above = y - TIP_GAP - tipSize.value.height
    return { x: Math.round(x), y: Math.round(above >= 0 ? above : y + TIP_GAP) }
  })

  watch(
    active,
    (index) => {
      if (index === null) return
      const tip = tipRef.value
      const el = tip instanceof HTMLElement ? tip : tip?.$el
      if (el?.offsetWidth) tipSize.value = { width: el.offsetWidth, height: el.offsetHeight }
    },
    { flush: 'post' }
  )

  function nearest(clientX: number): number | null {
    const element = plotElement()
    if (!element || !props.points.length) return null
    const x = clientX - element.getBoundingClientRect().left
    let best = 0
    let distance = Infinity
    props.points.forEach((_, index) => {
      const gap = Math.abs(xOf(index) - x)
      if (gap < distance) {
        distance = gap
        best = index
      }
    })
    return best
  }

  function onPointer(event: PointerEvent): void {
    active.value = nearest(event.clientX)
  }

  function onFocus(): void {
    if (props.points.length) active.value = props.points.length - 1
  }

  function onKey(event: KeyboardEvent): void {
    if (!props.points.length) return
    const last = props.points.length - 1
    const current = active.value ?? last
    const step = props.kind === 'line' ? Math.max(1, Math.round(props.points.length / 20)) : 1
    const moves: Record<string, number> = {
      ArrowLeft: Math.max(0, current - step),
      ArrowRight: Math.min(last, current + step),
      Home: 0,
      End: last,
    }
    const next = moves[event.key]
    if (next === undefined) return
    event.preventDefault()
    active.value = next
  }
  return {
    t,
    active,
    onPointer,
    onFocus,
    onKey,
    width,
    HEIGHT,
    LEFT,
    RIGHT,
    TOP,
    ticks,
    yOf,
    xOf,
    xLabels,
    xAnchor,
    columnPath,
    barWidth,
    baseline,
    areaPath,
    linePath,
    tooltipAt,
    tableRows,
  }
}
