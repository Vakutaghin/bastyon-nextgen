import {
  useTemplateRef,
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from 'vue'
import { useI18n } from 'vue-i18n'
import type { ChartPoint } from './stats-model'
import {
  drawHover,
  renderChart,
  type ChartKind,
  type ChartLayout,
  type ChartSeries,
} from './render-chart'
export function useChart(props: {
  title: string
  subtitle?: string
  points: ChartPoint[]
  series: ChartSeries[]
  kind: ChartKind
  height: number
  zeroBased: boolean
}) {
  const { locale } = useI18n()
  const hidden = ref(new Set<string>())
  const showTable = ref(false)
  const hostRef = useTemplateRef<{ $el: HTMLElement } | HTMLElement>('hostRef')
  const svgRef = useTemplateRef<SVGSVGElement>('svgRef')
  const tooltipRef = useTemplateRef<{ $el: HTMLElement } | HTMLElement>('tooltipRef')
  const width = ref(0)
  const hoverIndex = ref<number | null>(null)
  const layout = shallowRef<ChartLayout | null>(null)

  const visibleSeries = computed(() => props.series.filter((s) => !hidden.value.has(s.key)))
  const hoverPoint = computed(() =>
    hoverIndex.value === null ? null : (props.points[hoverIndex.value] ?? null)
  )
  /** В подсказке стопки — сверху вниз, как слои на графике. */
  const tooltipSeries = computed(() =>
    props.kind === 'stack' ? [...visibleSeries.value].reverse() : visibleSeries.value
  )
  const tableRows = computed(() => [...props.points].reverse())
  const ariaLabel = computed(() => [props.title, props.subtitle].filter(Boolean).join('. '))

  function totalAt(p: ChartPoint): number {
    return visibleSeries.value.reduce((s, x) => s + (p.values[x.key] ?? 0), 0)
  }

  function elementOf(r: { $el: HTMLElement } | HTMLElement | null): HTMLElement | null {
    if (!r) return null
    return r instanceof HTMLElement ? r : r.$el
  }

  function toggle(key: string): void {
    const next = new Set(hidden.value)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    hidden.value = next
  }

  function solo(key: string): void {
    const others = props.series.filter((s) => s.key !== key).map((s) => s.key)
    const alreadySolo = !hidden.value.has(key) && others.every((k) => hidden.value.has(k))
    hidden.value = alreadySolo ? new Set() : new Set(others)
  }

  function render(animate: boolean): void {
    const svg = svgRef.value
    if (!svg || !props.points.length || width.value <= 0) return
    layout.value = renderChart({
      svg,
      width: width.value,
      height: props.height,
      points: props.points,
      series: visibleSeries.value,
      kind: props.kind,
      locale: locale.value,
      animate,
      zeroBased: props.zeroBased,
    })
    if (hoverIndex.value !== null && hoverIndex.value >= props.points.length)
      hoverIndex.value = null
    drawHover(svg, layout.value, hoverIndex.value, visibleSeries.value, props.kind)
  }

  function placeTooltip(): void {
    const tip = elementOf(tooltipRef.value)
    const host = elementOf(hostRef.value)
    const l = layout.value
    if (!tip || !host || !l || hoverIndex.value === null) return
    const x = l.xOf(hoverIndex.value)
    const w = tip.offsetWidth
    const room = host.clientWidth
    // Справа от перекрестья, у правого края — слева от него.
    const left = x + 12 + w > room ? Math.max(0, x - 12 - w) : x + 12
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(l.top)}px)`
  }

  function setHover(index: number | null): void {
    hoverIndex.value = index
    if (svgRef.value) drawHover(svgRef.value, layout.value, index, visibleSeries.value, props.kind)
    if (index !== null) void nextTick(placeTooltip)
  }

  /** Ближайшая к указателю точка по горизонтали. */
  function onPointerMove(event: PointerEvent): void {
    const svg = svgRef.value
    const l = layout.value
    if (!svg || !l || !props.points.length) return
    const x = event.clientX - svg.getBoundingClientRect().left
    let best = 0
    let bestDist = Infinity
    for (let i = 0; i < props.points.length; i++) {
      const d = Math.abs(l.xOf(i) - x)
      if (d < bestDist) {
        bestDist = d
        best = i
      }
    }
    if (best !== hoverIndex.value) setHover(best)
  }

  function onFocus(): void {
    if (hoverIndex.value === null && props.points.length) setHover(props.points.length - 1)
  }

  function onKeydown(event: KeyboardEvent): void {
    const n = props.points.length
    if (!n) return
    const current = hoverIndex.value ?? n - 1
    if (event.key === 'ArrowLeft') setHover(Math.max(0, current - 1))
    else if (event.key === 'ArrowRight') setHover(Math.min(n - 1, current + 1))
    else if (event.key === 'Home') setHover(0)
    else if (event.key === 'End') setHover(n - 1)
    else if (event.key === 'Escape') setHover(null)
    else return
    event.preventDefault()
  }

  let observer: ResizeObserver | null = null

  function observe(): void {
    observer?.disconnect()
    const host = elementOf(hostRef.value)
    if (!host) return
    width.value = host.clientWidth
    observer = new ResizeObserver((entries) => {
      const w = Math.round(entries[0]?.contentRect.width ?? 0)
      if (w && w !== width.value) width.value = w
    })
    observer.observe(host)
  }

  onMounted(() => {
    observe()
    render(false)
  })

  onBeforeUnmount(() => observer?.disconnect())

  // Хост появляется и пропадает вместе с данными и таблицей.
  watch(
    hostRef,
    () =>
      void nextTick(() => {
        observe()
        render(false)
      })
  )

  watch(
    () => [props.points, props.kind, props.height, props.zeroBased, width.value, locale.value],
    () => void nextTick(() => render(false))
  )

  // Переключение серий — с плавным переходом.
  watch(hidden, () => void nextTick(() => render(true)))

  // Набор серий сменился (другой график в том же месте) — показываем все.
  watch(
    () => props.series.map((s) => s.key).join(','),
    () => (hidden.value = new Set())
  )
  return {
    hidden,
    showTable,
    visibleSeries,
    hoverPoint,
    tooltipSeries,
    tableRows,
    ariaLabel,
    totalAt,
    toggle,
    solo,
    setHover,
    onPointerMove,
    onFocus,
    onKeydown,
  }
}
