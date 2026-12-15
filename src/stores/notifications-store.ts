import { syncNotifications } from './notifications-sync'
import { saveLastBlockToSettings, saveHiddenIdsToSettings } from './notifications-settings'
import { defineStore } from 'pinia'
import { useAuthStore } from '@/stores'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import type {
  NotificationItem,
  NotificationPostSnapshot,
  NotificationCommentScore,
  NotificationCommentSnapshot,
  NotificationUserSnapshot,
} from './notifications-types'
import {
  enrichNotifications,
  fetchCommentScores,
  fetchCommentsById,
  fetchPosts,
} from './notifications-enricher'
import {
  isAnsweredInThread,
  isReplyableNotification,
  notificationParentId,
  type ThreadReply,
} from './notification-target'
import { rpcCall } from '@/helpers/api/request'
import { rpcEndpoints } from '@/helpers/api/rpc-endpoints'
import { isNotificationAllowed } from './notification-filtering'
import { useNotificationSettingsStore } from './notification-settings-store'
// Реэкспорт типов: внешние модули продолжают импортировать из @/stores/notifications-store.
export type {
  NotificationItem,
  NotificationType,
  NotificationPostSnapshot,
  NotificationCommentScore,
  NotificationCommentSnapshot,
  NotificationUserSnapshot,
} from './notifications-types'

/**
 * Сведения об отправителе из двух источников: непустые поля `over` поверх
 * `base`. Пустое имя снимка не затирает известное.
 */
function mergeUser<T extends NotificationUserSnapshot>(
  base: T | undefined,
  over: NotificationUserSnapshot | undefined
): T | undefined {
  if (!over) return base
  const out = { ...base, address: over.address } as T
  if (over.name?.trim()) out.name = over.name
  if (over.avatar) out.avatar = over.avatar
  if (over.reputation != null) out.reputation = over.reputation
  return out
}

/**
 * Как долго верить проверке «ответили ли вы»: ответ с другого устройства
 * за это время не увидим, зато открытие списка не опрашивает ветки заново.
 */
const ANSWER_CHECK_TTL_MS = 5 * 60 * 1000

/**
 * Сколько оценки комментариев считаются свежими: список перерисовывается от
 * каждого события, а спрашивать ноду об одном и том же подряд незачем.
 */
const SCORES_TTL_MS = 15_000

export const useNotificationsStore = defineStore('notifications', {
  state: () => ({
    items: [] as NotificationItem[],
    /** Скрытые пользователем id (по кнопке «Скрыть» или «Убрать все») */
    hiddenIds: new Set<string>() as Set<string>,
    loading: false,
    inited: false,
    failed: false,
    session: 0,
    /** Курсор фетча getmissedinfo (двигается на head сети при каждом опросе). */
    lastBlock: 0 as number,
    /**
     * Read-pointer: до какого блока пользователь реально видел уведомления.
     * Отдельно от lastBlock (P2-8) — двигается ТОЛЬКО по явному прочтению
     * (persistReadPointer при закрытии выпадашки), иначе новые уведомления
     * мгновенно становились бы «seen» из-за скачка курсора фетча на head.
     */
    readBlock: 0 as number,
    /** Адрес, для которого загружали — при смене пользователя сбрасываем inited */
    initedForAddress: null as string | null,
    /** Идёт init (boot/поллер/смена аккаунта) — второй параллельный не запускаем. */
    initInFlight: false,
    /** Номер запуска init: ответ старого запуска после reset/смены аккаунта игнорируется. */
    initSeq: 0,
    /** Колбэк при появлении новых уведомлений (тосты/звук). Вызывается после обновления items при опросе getmissedinfo. */
    onNewNotifications: null as ((items: NotificationItem[]) => void) | null,
    /** Кэш постов по txid — для превью и открытия PostModal */
    postCache: {} as Record<string, NotificationPostSnapshot & Record<string, unknown>>,
    /** Кэш комментариев по id (txid) — для превью и развёртывания текста */
    commentCache: {} as Record<string, NotificationCommentSnapshot & Record<string, unknown>>,
    /** Оценки комментариев (id → сейчас на ноде) — для лайков в списке. */
    commentScores: {} as Record<string, NotificationCommentScore>,
    /** Когда оценки комментария спрашивали (id → мс). */
    scoreChecks: new Map<string, number>(),
    /** Кэш профилей по адресу */
    profileCache: {} as Record<string, NotificationUserSnapshot & { profile?: UserProfile }>,
    /** Идёт фоновое обогащение — для скелетонов */
    enriching: false,
    /** id уведомлений, для которых уже запускали enrichVisible (антидубль) */
    enrichedIds: new Set<string>() as Set<string>,
    /** Адреса, чьи профили сейчас грузятся: имя и аватар — скелетоном. */
    pendingProfiles: new Set<string>() as Set<string>,
    /** Комментарии, на которые вы уже ответили («Вы ответили»). */
    answeredIds: new Set<string>() as Set<string>,
    /** Ветка `пост:корень` → когда её проверяли на ваш ответ. */
    answerChecks: new Map<string, number>() as Map<string, number>,
  }),
  getters: {
    /**
     * Список без скрытых и без запрещённых настройками, по убыванию nblock/time.
     * Фильтры раньше действовали только на тосты, а список показывал всё (S56).
     */
    list(): NotificationItem[] {
      const filters = useNotificationSettingsStore()
      const filtered = this.items.filter(
        (n) => !this.hiddenIds.has(n.id) && isNotificationAllowed(filters, n)
      )
      return [...filtered].sort((a, b) => (b.nblock ?? b.time) - (a.nblock ?? a.time))
    },
    /**
     * Бейдж — именно НЕПРОЧИТАННЫЕ: те, что новее read-pointer. Раньше считались
     * все нескрытые за всё время, и цифра не обнулялась никогда (S53).
     */
    unreadCount(): number {
      return this.unreadList.length
    },
    unreadList(): NotificationItem[] {
      const read = this.readBlock
      return this.list.filter((n) => (n.nblock ?? 0) > read)
    },
  },
  actions: {
    async init(opts?: { forceRefresh?: boolean }) {
      const auth = useAuthStore()
      const address = auth.getUserAddress
      if (!auth.isUserAuthenticated || !address) return
      if (this.initedForAddress && this.initedForAddress !== address) this.reset()
      if (!opts?.forceRefresh && this.inited && this.initedForAddress === address) return
      // In-flight guard: параллельный init (boot + поллер) дописывал бы items дважды.
      if (this.initInFlight) return

      const run = ++this.initSeq
      // Ответ, пришедший после смены аккаунта или более позднего init — чужой:
      // уведомления и тосты A иначе показывались пользователю B (S14).
      const stale = () => run !== this.initSeq || useAuthStore().getUserAddress !== address

      this.initInFlight = true
      this.initedForAddress = address
      this.inited = true
      this.failed = false
      this.loading = true
      try {
        await syncNotifications(this, address, stale, opts?.forceRefresh)
      } catch (e) {
        // Исключение из IDB/сети раньше оставляло loading=true навсегда.
        console.warn('[notifications] init failed', e)
        if (!stale()) {
          this.inited = false
          this.failed = true
        }
      } finally {
        if (run === this.initSeq) {
          this.initInFlight = false
          this.loading = false
        }
      }
    },

    /** Кладёт снимки события в кэши обогащения (переживают пересбор списка). */
    cacheSnapshots(items: NotificationItem[]) {
      for (const n of items) {
        const postId = n.shareId ?? n.commentSnapshot?.postid
        if (n.postSnapshot && postId) {
          this.postCache[postId] = { ...this.postCache[postId], ...n.postSnapshot }
        }
        if (n.commentSnapshot) {
          this.commentCache[n.id] = { ...this.commentCache[n.id], ...n.commentSnapshot }
        }
        const fromAddr = n.from ?? n.fromSnapshot?.address
        if (n.fromSnapshot && fromAddr) {
          this.profileCache[fromAddr] = mergeUser(this.profileCache[fromAddr], n.fromSnapshot)!
        }
      }
    },

    setOnNewNotifications(cb: ((items: NotificationItem[]) => void) | null) {
      this.onNewNotifications = cb
    },
    /**
     * Сброс при смене/выходе аккаунта (X9). Колбэк тостов не трогаем — его
     * ставит main.ts один раз на всё приложение; после выхода и нового входа
     * тосты иначе переставали приходить.
     */
    reset() {
      this.session++
      this.failed = false
      this.initSeq++ // обесценивает ответы init, которые ещё в полёте
      this.initInFlight = false
      this.loading = false
      this.items = []
      this.hiddenIds = new Set()
      this.inited = false
      this.initedForAddress = null
      this.lastBlock = 0
      this.readBlock = 0
      this.postCache = {}
      this.commentCache = {}
      this.commentScores = {}
      this.scoreChecks = new Map()
      this.profileCache = {}
      this.enrichedIds = new Set()
      this.pendingProfiles = new Set()
      this.enriching = false
      this.answeredIds = new Set()
      this.answerChecks = new Map()
    },
    setItems(items: NotificationItem[]) {
      this.items = items
    },
    add(item: NotificationItem) {
      if (this.items.some((n) => n.id === item.id)) return
      this.items = [item, ...this.items]
    },

    /**
     * При закрытии списка только двигаем указатель блока (прочитано до).
     * Уведомления не скрываются автоматически.
     */
    async persistReadPointer() {
      const auth = useAuthStore()
      const address = auth.getUserAddress
      // Явное прочтение: двигаем read-pointer на текущий курсор фетча (P2-8)
      // и персистим именно read-pointer.
      if (!address || address !== this.initedForAddress) return
      this.readBlock = Math.max(this.readBlock, this.lastBlock)
      if (this.readBlock > 0) {
        await saveLastBlockToSettings(address, this.readBlock)
      }
    },

    /**
     * Скрыть одно уведомление (по кнопке «Скрыть уведомление» в меню).
     */
    async hideNotification(id: string) {
      this.hiddenIds = new Set([...this.hiddenIds, id])
      const auth = useAuthStore()
      const address = auth.getUserAddress
      if (address) await saveHiddenIdsToSettings(address, this.hiddenIds)
    },

    /**
     * Скрыть все уведомления (кнопка «Убрать все»). `ids` — только эти: так
     * при фильтре «Комментарии» убираются комментарии, а не весь список.
     */
    async hideAllNotifications(only?: string[]) {
      const ids = only ?? this.list.map((n) => n.id)
      this.hiddenIds = new Set([...this.hiddenIds, ...ids])
      const auth = useAuthStore()
      const address = auth.getUserAddress
      if (address) await saveHiddenIdsToSettings(address, this.hiddenIds)
    },

    /**
     * Догрузить недостающие данные для уведомлений (посты, комментарии, профили).
     * Делегирует в notifications-enricher; здесь — только пробрасывание state.
     */
    async enrichVisible(notifications: NotificationItem[]) {
      const session = this.session
      await enrichNotifications(
        {
          postCache: this.postCache,
          commentCache: this.commentCache,
          profileCache: this.profileCache,
          enrichedIds: this.enrichedIds,
          pendingProfiles: this.pendingProfiles,
        },
        notifications,
        (v) => {
          if (session === this.session) this.enriching = v
        }
      )
    },

    /**
     * Комментарий по id — в кеш, если его там ещё нет. Нужен по клику, когда
     * список не успел его догрузить: у оценки комментария пост известен
     * только из него. false — нода комментария не отдала.
     */
    async ensureComment(id: string): Promise<boolean> {
      const commentCache = this.commentCache
      if (!commentCache[id]?.postid) {
        try {
          await fetchCommentsById({ commentCache }, [id])
        } catch (e) {
          console.warn('[notifications] load comment failed', e)
        }
      }
      return commentCache === this.commentCache && !!commentCache[id]?.postid
    },

    /** Пост по txid — в кеш, если его там ещё нет. false — нода поста не отдала. */
    async ensurePost(id: string): Promise<boolean> {
      const postCache = this.postCache
      if (!postCache[id]?.address) {
        try {
          await fetchPosts({ postCache }, [id])
        } catch (e) {
          console.warn('[notifications] load post failed', e)
        }
      }
      return postCache === this.postCache && !!postCache[id]?.address
    },

    /**
     * Оценки комментариев из списка — какие они сейчас. `force` — спросить и
     * недавно спрошенные: список только что открыли.
     */
    async loadCommentScores(items: NotificationItem[], force = false): Promise<void> {
      const me = useAuthStore().getUserAddress
      if (!me) return
      const now = Date.now()
      const ids = items
        .filter(isReplyableNotification)
        .map((item) => item.id)
        .filter((id) => force || now - (this.scoreChecks.get(id) ?? 0) >= SCORES_TTL_MS)
      if (ids.length === 0) return
      for (const id of ids) this.scoreChecks.set(id, now)
      const run = this.session
      try {
        const scores = await fetchCommentScores(me, ids)
        // Пока ждали, сменили аккаунт: чужое «вы оценили» сюда не пишем.
        if (run !== this.session || me !== useAuthStore().getUserAddress) return
        const next = { ...this.commentScores }
        for (const score of scores) next[score.id] = score
        this.commentScores = next
      } catch (e) {
        if (run !== this.session) return
        // Не вышло — следующий показ списка спросит снова, не выжидая.
        for (const id of ids) this.scoreChecks.delete(id)
        console.warn('[notifications] comment scores failed', e)
      }
    },

    /** Вы ответили на комментарий из этого приложения — отметка сразу, без ноды. */
    markAnswered(commentId: string) {
      if (!commentId || this.answeredIds.has(commentId)) return
      this.answeredIds = new Set([...this.answeredIds, commentId])
    },

    /**
     * Ответили ли вы на комментарии из списка: ветку каждого — одним запросом
     * `getcomments`, ваш ответ в ней — тот, что адресован комментарию. Нужны
     * пост и ветка комментария: у старых записей ветка известна после догрузки.
     */
    async checkAnswered(items: NotificationItem[]) {
      const me = useAuthStore().getUserAddress
      if (!me) return
      const now = Date.now()
      const session = this.session
      const threads = new Map<string, { postId: string; root: string; ids: string[] }>()
      for (const item of items) {
        if (!isReplyableNotification(item) || this.answeredIds.has(item.id)) continue
        const { comment } = this.getEnrichment(item)
        const postId = item.shareId ?? comment?.postid
        const parentId = notificationParentId(item, comment)
        if (!postId || parentId === undefined) continue
        const root = parentId || item.id
        const key = `${postId}:${root}`
        if (now - (this.answerChecks.get(key) ?? 0) < ANSWER_CHECK_TTL_MS) continue
        const thread = threads.get(key) ?? { postId, root, ids: [] }
        thread.ids.push(item.id)
        threads.set(key, thread)
      }
      await Promise.all(
        [...threads].map(async ([key, { postId, root, ids }]) => {
          try {
            const replies = await rpcCall<ThreadReply[]>({
              method: rpcEndpoints.getComments,
              parameters: [postId, root, me],
              options: { auth: false },
            })
            if (session !== this.session || me !== useAuthStore().getUserAddress) return
            const list = Array.isArray(replies) ? replies : []
            const answered = ids.filter((id) => isAnsweredInThread(list, me, id, root))
            if (answered.length) this.answeredIds = new Set([...this.answeredIds, ...answered])
            this.answerChecks.set(key, Date.now())
          } catch (e) {
            console.warn('[notifications] answered check failed', e)
          }
        })
      )
    },

    /**
     * Превью данных для конкретного уведомления — берёт из snapshot или кэша.
     * Используется компонентом для отрисовки богатой карточки.
     */
    getEnrichment(item: NotificationItem) {
      // У оценки комментария комментарий — commentId, а пост известен только из него.
      const comment = item.commentSnapshot ?? this.commentCache[item.commentId ?? item.id]
      const postId = item.shareId ?? comment?.postid
      const post = item.postSnapshot ?? (postId ? this.postCache[postId] : undefined)
      const fromAddr = item.from ?? item.fromSnapshot?.address
      const fromCached = fromAddr ? this.profileCache[fromAddr] : undefined
      // Снимок у большинства событий — один адрес: имя и аватар тогда из
      // догруженного профиля, иначе вместо ника стоял адрес.
      const from = mergeUser(fromCached, item.fromSnapshot)
      return { post, comment, from }
    },

    /** Имя отправителя ещё грузится: в карточке — скелетон, а не адрес. */
    isActorPending(item: NotificationItem): boolean {
      const addr = item.from ?? item.fromSnapshot?.address
      return !!addr && !this.getEnrichment(item).from?.name && this.pendingProfiles.has(addr)
    },
  },
})
