import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { appToast } from '@/services/toast/app-toast'
import { useAuthStore } from '@/blockchain'
import { formatLongDate } from '@/helpers/common/date-formatter'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerArchiveStore } from '@/features/messenger/store/messenger-archive-store'
import { archivableChatId, type ArchiveMode } from '@/features/messenger/lib/archive-prefs'
import { useMessengerPrivacyStore } from '@/features/messenger/store/messenger-privacy-store'
import type { ChatPrivacy } from '@/features/messenger/lib/chat-privacy'
import type { DialogOptions } from '@/services/dialog-types'
interface ChatRow {
  id: string
  name: string
  avatar?: string
  /** Чат в списке мессенджера: его можно включать и выключать. */
  joined: boolean
  saving: boolean
  count: number
  firstTs: number
  lastTs: number
}

export function useChatSettings(confirm: (options: DialogOptions) => void) {
  const MODES: ArchiveMode[] = ['all', 'selected']
  const PRIVACY_KEYS: Array<keyof ChatPrivacy> = ['online', 'typing', 'recording']
  /** С какого числа чатов показывать поиск. */
  const SEARCH_FROM = 8

  const { t } = useI18n()
  const auth = useAuthStore()
  const messenger = useMessengerStore()
  const archive = useMessengerArchiveStore()
  const privacy = useMessengerPrivacyStore()
  const query = ref('')

  // Копию открывает вход в мессенджер; настройки могли открыть раньше него.
  onMounted(() => {
    if (auth.address && auth.keyPair && (!archive.ready || archive.account !== auth.address)) {
      void archive.attach(auth.address, auth.keyPair.privateKey)
    }
    // Настройки открыли раньше мессенджера — приватность аккаунта с прошлого раза.
    if (auth.address) privacy.attach(auth.address)
  })

  /** Чаты мессенджера и чаты, от которых осталась только копия. */
  const rows = computed<ChatRow[]>(() => {
    const out = new Map<string, ChatRow>()
    for (const d of messenger.dialogs) {
      if (!archivableChatId(d.id) || d.invite) continue
      const stats = archive.stats[d.id]
      out.set(d.id, {
        id: d.id,
        name: d.partner.name || archive.infos[d.id]?.name || t('settings.chats.unnamed'),
        avatar: d.partner.avatar,
        joined: true,
        saving: archive.isArchived(d.id),
        count: stats?.count ?? 0,
        firstTs: stats?.firstTs ?? 0,
        lastTs: stats?.lastTs ?? 0,
      })
    }
    for (const [id, stats] of Object.entries(archive.stats)) {
      if (out.has(id)) continue
      const info = archive.infos[id]
      out.set(id, {
        id,
        name: info?.name || t('settings.chats.unnamed'),
        avatar: info?.avatar,
        joined: false,
        saving: false,
        ...stats,
      })
    }
    // Сначала те, где что-то сохранено (свежие сверху), потом остальные — как в списке.
    return [...out.values()].sort(
      (a, b) => (b.count ? b.lastTs || 1 : 0) - (a.count ? a.lastTs || 1 : 0)
    )
  })

  const shownRows = computed<ChatRow[]>(() => {
    const q = query.value.trim().toLowerCase()
    return q ? rows.value.filter((r) => r.name.toLowerCase().includes(q)) : rows.value
  })

  const totalMessages = computed<number>(() =>
    Object.values(archive.stats).reduce((sum, s) => sum + s.count, 0)
  )
  const savedChats = computed<number>(() => Object.keys(archive.stats).length)

  function rowMeta(row: ChatRow): string {
    if (!row.joined) {
      return `${t('settings.chats.messages', { n: row.count }, row.count)} · ${t('settings.chats.left')}`
    }
    if (row.count) {
      const since = t('settings.chats.since', { date: formatLongDate(row.firstTs) })
      return `${t('settings.chats.messages', { n: row.count }, row.count)} · ${since}`
    }
    return row.saving ? t('settings.chats.nothingYet') : t('settings.chats.notSaving')
  }

  function onEnabled(on: boolean): void {
    void archive.setEnabled(Boolean(on))
  }

  /** Копию одного чата — с подтверждением: то, что сервер уже стёр, пропадёт насовсем. */
  function onDeleteChat(row: ChatRow): void {
    const owner = archive.account
    const lines = [t('settings.chats.deleteCopyText', { n: row.count }, row.count)]
    if (row.saving) lines.push(t('settings.chats.stillSaving'))
    confirm({
      title: t('settings.chats.deleteCopyTitle', { name: row.name }),
      content: lines.join(' '),
      okText: t('settings.chats.deleteCopy'),
      danger: true,
      cancelText: t('messenger.cancel'),
      centered: true,
      onOk: async () => {
        if (!owner || owner !== archive.account || owner !== auth.address) return
        await archive.removeChat(row.id)
        appToast.success({ message: t('settings.chats.deleted') })
      },
    })
  }

  /** Всё сразу — двумя вопросами подряд: второй — о том, что не вернуть. */
  function onDeleteAll(): void {
    const owner = archive.account
    const n = totalMessages.value
    const lines = [t('settings.chats.deleteAllText', { n, chats: savedChats.value }, n)]
    if (archive.prefs.enabled) lines.push(t('settings.chats.stillSaving'))
    confirm({
      title: t('settings.chats.deleteAllTitle'),
      content: lines.join(' '),
      okText: t('settings.chats.deleteAllOk'),
      danger: true,
      cancelText: t('messenger.cancel'),
      centered: true,
      onOk: () => {
        confirm({
          title: t('settings.chats.deleteAllSureTitle'),
          content: t('settings.chats.deleteAllSureText'),
          okText: t('settings.chats.deleteAllSureOk'),
          danger: true,
          cancelText: t('messenger.cancel'),
          centered: true,
          onOk: async () => {
            if (!owner || owner !== archive.account || owner !== auth.address) return
            await archive.removeAll()
            appToast.success({ message: t('settings.chats.deletedAll') })
          },
        })
      },
    })
  }

  return {
    t,
    auth,
    archive,
    privacy,
    query,
    rows,
    shownRows,
    totalMessages,
    savedChats,
    rowMeta,
    onEnabled,
    onDeleteChat,
    onDeleteAll,
    MODES,
    PRIVACY_KEYS,
    SEARCH_FROM,
  }
}
