import { computed, onMounted, onUnmounted, ref } from 'vue'

export function scrollToTop(): void {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

export function useScrollToTop() {
  const pastFirstScreen = ref(false)
  const hovered = ref(false)
  const visible = computed(() => pastFirstScreen.value || hovered.value)

  function update(): void {
    pastFirstScreen.value = window.scrollY > window.innerHeight
  }

  // При прокрутке мышью кнопка остаётся под курсором. Касание её не удерживает.
  function onPointerEnter(event: PointerEvent): void {
    hovered.value = event.pointerType === 'mouse'
  }

  function goUp(): void {
    hovered.value = false
    scrollToTop()
  }

  onMounted(() => {
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
  })

  onUnmounted(() => {
    window.removeEventListener('scroll', update)
    window.removeEventListener('resize', update)
  })

  return { visible, hovered, onPointerEnter, goUp }
}
