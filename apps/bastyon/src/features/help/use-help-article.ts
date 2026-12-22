import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { HelpLibrary, HelpTopic, HelpLinkTarget } from '@/helpers/help/help-types'
import { useHelpView } from './help-view'

export function useHelpArticle(props: { topic: HelpTopic; library: HelpLibrary }) {
  const { t } = useI18n()
  const view = useHelpView()

  const crumbs = computed(() => props.library.trail.get(props.topic.id) ?? [])
  const position = computed(() => props.library.order.indexOf(props.topic.id))
  const prev = computed(() => (position.value > 0 ? props.library.order[position.value - 1] : null))
  const next = computed(() =>
    position.value >= 0 ? (props.library.order[position.value + 1] ?? null) : null
  )

  const platforms = computed(() =>
    props.topic.platforms.length
      ? t('help.article.platforms', {
          list: props.topic.platforms.map((p) => t(`help.platform.${p}`)).join(', '),
        })
      : ''
  )

  function titleOf(id: string): string {
    return props.library.topics.get(id)?.title ?? id
  }

  function target(id: string): HelpLinkTarget {
    return { kind: 'topic', topic: id, anchor: null }
  }

  function go(event: MouseEvent, to: HelpLinkTarget): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return
    event.preventDefault()
    view.navigate(to)
  }

  return { t, crumbs, prev, next, platforms, titleOf, target, go }
}
