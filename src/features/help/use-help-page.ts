// Страница справки: всё её состояние — в адресе. Статья — `/help/<id>`,
// раздел — `#якорь`, подсветка найденного — `?hl=<запрос>`. Поэтому «Назад»
// и «Вперёд» шапки, ссылки и обновление страницы работают сами.
import {
  computed,
  inject,
  provide,
  ref,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { HELP_VIEW, findHelpSection, topicPath } from '@/features/help/help-view'
import { setDocumentTitle } from '@/composables/use-document-title'
import { useHelpLibrary } from '@/composables/use-help-library'
import { copyText } from '@/helpers/common/clipboard'
import { publicHelpUrl } from '@/helpers/common/share-origin'
import { GLOSSARY_TOPIC } from '@/helpers/help/help-library'
import { queryStems } from '@/helpers/help/help-stem'
import type { HelpLibrary, HelpLinkTarget, HelpTopic } from '@/helpers/help/help-types'

export type HelpTab = 'contents' | 'index' | 'search' | 'favorites'

export interface HelpPage {
  library: ShallowRef<HelpLibrary | null>
  failed: Ref<boolean>
  retry: () => void
  topicId: ComputedRef<string | null>
  topic: ComputedRef<HelpTopic | null>
  highlighted: ComputedRef<boolean>
  tab: Ref<HelpTab>
  /** Что набрано во вкладках «Указатель» и «Поиск» — не теряется при переключении. */
  indexFilter: Ref<string>
  searchQuery: Ref<string>
  navigate: (target: HelpLinkTarget, highlight?: string) => void
  openTopic: (id: string, highlight?: string) => void
  clearHighlight: () => void
  copyLink: () => Promise<void>
  /** Путь по оглавлению для списков: «Книга › Раздел». */
  whereIs: (id: string) => string
}

export const HELP_PAGE: InjectionKey<HelpPage> = Symbol('help-page')

export function useHelpPageContext(): HelpPage {
  const page = inject(HELP_PAGE)
  if (!page) throw new Error('help navigator outside of the help page')
  return page
}

function decodeHash(hash: string): string {
  const raw = hash.replace(/^#/, '')
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

export function useHelpPage(): HelpPage {
  const route = useRoute()
  const router = useRouter()
  const { t } = useI18n()
  const { library, failed, retry } = useHelpLibrary()

  const topicId = computed(() =>
    typeof route.params.topic === 'string' && route.params.topic ? route.params.topic : null
  )
  const topic = computed(() =>
    topicId.value ? (library.value?.topics.get(topicId.value) ?? null) : null
  )
  const hl = computed(() => (typeof route.query.hl === 'string' ? route.query.hl : ''))
  const highlight = computed(() => queryStems(hl.value))
  const highlighted = computed(() => highlight.value.length > 0)
  const tab = ref<HelpTab>(hl.value ? 'search' : 'contents')
  const indexFilter = ref('')
  const searchQuery = ref(hl.value)
  watch(hl, (value) => {
    if (!value) return
    tab.value = 'search'
    searchQuery.value = value
  })

  function openTopic(id: string, query?: string): void {
    void router.push({ path: topicPath(id), query: query ? { hl: query } : {} })
  }

  function navigate(target: HelpLinkTarget, query?: string): void {
    if (target.kind === 'home') void router.push('/help')
    else if (target.kind === 'app') void router.push(target.path)
    else if (target.kind === 'topic' || target.kind === 'term') {
      const id = target.kind === 'term' ? GLOSSARY_TOPIC : target.topic
      const anchor = target.anchor
      void router.push({
        path: topicPath(id),
        hash: anchor ? `#${anchor}` : '',
        query: query ? { hl: query } : {},
      })
    }
  }

  provide(HELP_VIEW, { library, highlight, navigate })

  // Снятие подсветки меняет только query. Заголовок статьи сохраняем и в этом случае.
  watch(
    [topic, () => route.fullPath, () => t('routes.help')],
    () => {
      if (route.name === 'help') setDocumentTitle(topic.value?.title ?? t('routes.help'))
    },
    { immediate: true, flush: 'post' }
  )

  // Новая статья — к началу, раздел — к нему. Ждём, пока справка загрузится.
  watch(
    [topicId, () => route.hash, library],
    ([, hash, lib], _, cleanup) => {
      if (!lib) return
      const frame = requestAnimationFrame(() => {
        const anchor = decodeHash(hash)
        const root = document.querySelector('main article')
        const target = root && anchor ? findHelpSection(root, anchor) : null
        if (target) target.scrollIntoView({ block: 'start' })
        else window.scrollTo({ top: 0 })
      })
      cleanup(() => cancelAnimationFrame(frame))
    },
    { immediate: true, flush: 'post' }
  )

  function clearHighlight(): void {
    void router.replace({ path: route.path, hash: route.hash })
  }

  async function copyLink(): Promise<void> {
    const copied = await copyText(publicHelpUrl(library.value?.locale ?? 'en', topicId.value))
    if (copied) appToast.success({ message: t('help.toolbar.linkCopied') })
    else appToast.error({ message: t('help.toolbar.copyFailed') })
  }

  function whereIs(id: string): string {
    const lib = library.value
    if (!lib) return ''
    return (lib.trail.get(id) ?? []).map((book) => lib.topics.get(book)?.title ?? book).join(' › ')
  }

  const page: HelpPage = {
    library,
    failed,
    retry,
    topicId,
    topic,
    highlighted,
    tab,
    indexFilter,
    searchQuery,
    navigate,
    openTopic,
    clearHighlight,
    copyLink,
    whereIs,
  }
  provide(HELP_PAGE, page)
  return page
}
