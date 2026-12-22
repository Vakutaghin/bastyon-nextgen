import { barteron } from '@nextgen/barteron/identity'
import { previewBarteron } from '@/mini-apps/registry/barteron'
/**
 * Навигация по выбранному результату в header-search dropdown.
 * Каждый `onSelect*` коммитит выбор в `useSearchStore`, эмитит `close`
 * и переходит роутером в нужный раздел. Дополнительно — текстовые утилиты
 * для отображения.
 *
 * См. CODE_AUDIT.md §1.
 */
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import type { Ref } from 'vue'
import type { Router } from 'vue-router'
import { useSearchStore } from '@/stores/search-store'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import { safeDecode } from '@/composables/use-feed'
import type { RemoteAppEntry } from '@/mini-apps/registry/remote-registry'
import type { SearchUserResult } from '@/types/rpc-responses/search-users'
import type { SearchPost } from '@/types/rpc-responses/search-posts'
import type { SearchTag } from '@/types/rpc-responses/search-tags'
import { t } from '@/i18n'

export interface SearchNavigation {
  onSelectUser: (u: SearchUserResult) => void
  onSelectTag: (t: SearchTag) => void
  onSelectPost: (p: SearchPost) => void
  onSelectApp: (entry: RemoteAppEntry) => void
  onSeeAll: (type: 'users' | 'tags' | 'posts') => void
  initialOf: (u: SearchUserResult) => string
  /** Нормализованный URL аватара (голый хеш и `pocketnet.app:8092` — не URL, S58) */
  avatarOf: (u: SearchUserResult) => string | null
  initialOfApp: (name: string) => string
  postTitle: (p: SearchPost) => string
  truncate: (text: string, max: number) => string
}

export function useSearchNavigation(
  router: Router,
  query: Ref<string>,
  emitClose: () => void,
  openApp: (path: string) => void = (path) => void router.push(path),
  openPost?: (id: string) => void
): SearchNavigation {
  const searchStore = useSearchStore()
  const appsStore = useAppsStore()

  function commitAndClose(): string {
    const value = searchStore.commit(query.value)
    emitClose()
    return value
  }

  function onSelectUser(u: SearchUserResult): void {
    searchStore.commitUser(u.address, u.name, u.i)
    emitClose()
    router.push({ name: 'profile', params: { userName: u.address } })
  }

  function onSelectTag(t: SearchTag): void {
    searchStore.commitTag(t.tag)
    emitClose()
    router.push({ path: '/search', query: { q: `#${t.tag}`, type: 'posts' } })
  }

  function onSelectPost(p: SearchPost): void {
    const value = commitAndClose()
    const id = p.txid || p.hash
    if (openPost && id) return openPost(id)
    router.push({ path: '/search', query: { q: value, type: 'posts', focus: p.txid || p.hash } })
  }

  function onSelectApp(entry: RemoteAppEntry): void {
    // Открываем mini-app по той же схеме, что и mini-apps-grid:
    // если приложение ещё не установлено — регистрируем его в локальном
    // сторе, затем переходим на /app/<id>.
    if (previewBarteron && entry.id === barteron.id) {
      if (entry.scope !== barteron.scope) return
      searchStore.commitApp(barteron.id, barteron.name, undefined, barteron.scope)
      emitClose()
      openApp('/app/' + barteron.id)
      return
    }
    if (appsStore.installFromRemoteEntry(entry) === null) return
    // scope в истории — чтобы «Недавнее» открывалось и после перезапуска (S46).
    searchStore.commitApp(entry.id, entry.name, entry.icon, entry.scope, entry.publicId)
    emitClose()
    openApp(`/app/${encodeURIComponent(entry.id)}`)
  }

  function onSeeAll(type: 'users' | 'tags' | 'posts'): void {
    const value = commitAndClose()
    if (!value) return
    router.push({ path: '/search', query: { q: value, type } })
  }

  function avatarOf(u: SearchUserResult): string | null {
    return resolveAvatarUrl(u as unknown as Record<string, unknown>) ?? null
  }
  function initialOf(u: SearchUserResult): string {
    const src = u.name || u.address
    return (src?.[0] ?? '?').toUpperCase()
  }

  function initialOfApp(name: string): string {
    return (name?.[0] ?? '?').toUpperCase()
  }

  function truncate(text: string, max: number): string {
    if (!text) return ''
    return text.length > max ? text.slice(0, max - 1) + '…' : text
  }

  function postTitle(p: SearchPost): string {
    // Поля `c` и `m` приходят URL-encoded — без декода в UI получаются
    // кракозябры (см. safeDecode в use-feed.ts, используется в adaptPostData).
    const caption = safeDecode(p.c || '')
    if (caption) return caption
    const message = safeDecode(p.m || '')
    if (message) return message.slice(0, 80)
    return p.txid || t('search.postFallback')
  }

  return {
    onSelectUser,
    onSelectTag,
    onSelectPost,
    onSelectApp,
    onSeeAll,
    initialOf,
    avatarOf,
    initialOfApp,
    postTitle,
    truncate,
  }
}
