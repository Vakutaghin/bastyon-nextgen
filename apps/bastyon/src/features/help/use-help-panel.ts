import { computed, provide, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useHelpLibrary } from '@/composables/use-help-library'
import { GLOSSARY_TOPIC } from '@/helpers/help/help-library'
import type { HelpLinkTarget } from '@/helpers/help/help-types'
import { useHelpStore } from '@/stores/help-store'
import { HELP_VIEW, findHelpSection, topicPath } from './help-view'

export function useHelpPanel() {
  const { t } = useI18n()
  const router = useRouter()
  const help = useHelpStore()
  const { library, failed, retry } = useHelpLibrary()
  const body = useTemplateRef<HTMLElement>('body')
  const topic = computed(() => library.value?.topics.get(help.panelTopic ?? '') ?? null)

  function navigate(target: HelpLinkTarget) {
    if (target.kind === 'topic' || target.kind === 'term') {
      help.followInPanel(target.kind === 'term' ? GLOSSARY_TOPIC : target.topic, target.anchor)
    } else if (target.kind === 'home' || target.kind === 'app') {
      help.closePanel()
      void router.push(target.kind === 'home' ? '/help' : target.path)
    }
  }
  function openFull() {
    if (!help.panelTopic) return
    const path = topicPath(help.panelTopic, help.panelAnchor)
    help.closePanel()
    void router.push(path)
  }
  provide(HELP_VIEW, { library, highlight: ref<readonly string[]>([]), navigate })

  // Одна и та же статья может одновременно находиться на странице и в панели.
  watch(
    [body, topic, () => help.panelAnchor],
    ([root, article, anchor], _, cleanup) => {
      if (!root || !article) return
      const frame = requestAnimationFrame(() => {
        const target = anchor && findHelpSection(root, anchor)
        if (target) target.scrollIntoView({ block: 'start' })
        else root.parentElement?.scrollTo({ top: 0 })
      })
      cleanup(() => cancelAnimationFrame(frame))
    },
    { flush: 'post' }
  )

  return { t, help, library, failed, retry, topic, openFull }
}
