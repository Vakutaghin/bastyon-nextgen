// Глобальный перехват кликов по IPFS-ссылкам (ipfs:// / ipns:// / /ipfs/<cid> /
// /ipns/<name>) и открытие их в отдельном нативном окне-просмотрщике (Tauri
// WebviewWindow). Один делегат на document ловит ссылки из любого места
// (v-html-контент постов, меншены, «о себе» и т.д.).
//
// Слушатель вешается ВЕЗДЕ (веб/десктоп). Есть ли своя нода (Tier 1), решает
// ipfs-store. Без неё — в вебе, на телефоне и на компьютере без модуля —
// ссылку открывает ipfs-browser-open: содержимое качает узел IPFS в самом
// приложении (helpers/ipfs/ipfs-node.ts), публичные шлюзы приложениям с
// сентября 2026 не отвечают (см. ipfs-viewer.ts).
//
// Tor: IPFS НЕ торифицирован ни в одном звене — окно-просмотрщик грузит URL без
// прокси, а Kubo и узел в приложении дозваниваются до других узлов напрямую и
// светят реальный IP вместе с запрашиваемым CID. Поэтому под Tor не открываем
// ВООБЩЕ, а флаг перечитываем после каждого await — он мог включиться, пока
// шли consent/установка (до 10 мин).
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { dialogs } from '@/services/dialogs'
import {
  parseIpfsLink,
  parseIpfsSecret,
  parseIpfsSize,
  type IpfsSecret,
  type IpfsTarget,
} from '@/helpers/ipfs/ipfs-link'
import { buildIpfsViewerUrl, IPFS_GATEWAY } from '@/helpers/ipfs/ipfs-viewer'
import { ipfsAddress } from '@/helpers/ipfs/ipfs-recent'
import { classify, detectViewerOs, downloadFilename } from '@/helpers/ipfs/ipfs-content'
import { stopIpfsNode } from '@/helpers/ipfs/ipfs-node-loader'
import { probeContent } from '@/helpers/ipfs/ipfs-download'
import {
  useIpfsStore,
  type IpfsGatewaySource,
  type IpfsSaveProgress,
  type IpfsViewerStatus,
} from '@/stores/ipfs-store'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { t } from '@/i18n'
import { useIpfsNodeViewerStore } from '@/stores/ipfs-node-viewer-store'
import { openIpfsInBrowser } from './ipfs-browser-open'

/** FNV-1a 32-bit → 8 hex: дешёвый стабильный хэш строки для меток окон. */
function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/**
 * Метка окна: одно окно на CID/имя (повторный клик — фокус, а не дубль).
 * Хвост — хэш ПОЛНОГО корня: одна лишь очистка от `.`/`-` склеивала бы
 * `en.wikipedia-on-ipfs.org` и `enwikipedia-on-ipfs.org` в одну метку.
 */
export function windowLabel(target: IpfsTarget): string {
  const safe = target.root.replace(/[^A-Za-z0-9]/g, '').slice(0, 24)
  return `ipfs-${target.namespace}-${safe}-${fnv1a(target.root)}`
}

// Коалесинг конкурентных открытий одного и того же CID. Между getByLabel и
// созданием окна есть длинные await (resolveGateway/проба), поэтому двойной клик
// иначе прошёл бы дедуп и создал два окна с одной меткой / два save-диалога.
const inFlight = new Set<string>()

type IpfsStore = ReturnType<typeof useIpfsStore>

/**
 * true = Tor включён → показали модалку, продолжать нельзя. Вызывать ПОСЛЕ каждого
 * await (а не по снимку до него): consent/установка/диалог могут длиться минуты.
 */
function torBlocked(store: IpfsStore): boolean {
  if (!store.torActive) return false
  store.showTorBlocked()
  return true
}

/**
 * Текст ошибки сохранения: коды проверки по CID из Rust (verify.rs) — по-русски,
 * остальное (сеть, диск) — как есть.
 */
export function saveErrorText(message: string | null): string {
  const m = message ?? ''
  if (m.startsWith('verify-mismatch')) return t('header.ipfsVerifyMismatch')
  if (m.startsWith('verify-unsupported')) return t('header.ipfsVerifyUnsupported')
  if (m.startsWith('verify-too-large')) return t('header.ipfsVerifyTooLarge')
  if (m.startsWith('verify-missing')) return t('header.ipfsVerifyIncomplete')
  return m ? t('common.technicalDetails', { message: m }) : ''
}

/**
 * Окно прогресса сохранения: появляется, когда место выбрано (первый отчёт
 * Rust), и даёт отменить. Закрывается по завершении — дальше итоговое окно.
 */
export type IpfsDialogs = Pick<typeof dialogs, 'info' | 'confirm' | 'success' | 'error'> & {
  active?: () => boolean
}

function saveProgressWindow(ui: IpfsDialogs): {
  onProgress: (progress: IpfsSaveProgress) => void
  close: () => void
} {
  let modal: ReturnType<typeof dialogs.info> | null = null
  const text = (p: IpfsSaveProgress): string => {
    // Шлюз может искать файл в сети минуту — это не зависание.
    if (p.received === 0) return t('header.ipfsSaveWaiting')
    const done = formatFileSize(p.total ? Math.min(p.received, p.total) : p.received)
    return p.total
      ? t('header.ipfsWebProgress', { done, total: formatFileSize(p.total) })
      : t('header.ipfsSaveProgress', { done })
  }
  return {
    onProgress: (p) => {
      if (ui.active?.() === false) return
      if (modal) {
        modal.update({ content: text(p) })
        return
      }
      modal = ui.info({
        title: t('header.ipfsWebDownloadingTitle'),
        content: text(p),
        okText: t('header.ipfsSaveCancel'),
        onOk: () => p.cancel(),
      })
    },
    close: () => modal?.destroy(),
  }
}

/**
 * Обычный (не приватный) файл — на диск. Через публичный шлюз Rust собирает
 * его из CAR с проверкой каждого блока по CID; с локальной ноды — потоком.
 */
async function saveFile(
  store: IpfsStore,
  source: IpfsGatewaySource,
  target: IpfsTarget,
  suggestedName: string,
  size: number | null,
  ui: IpfsDialogs
): Promise<void> {
  const progress = saveProgressWindow(ui)
  const result = await store.saveFile(source, target, suggestedName, {
    sizeHint: size,
    onProgress: progress.onProgress,
  })
  progress.close()
  if (ui.active?.() === false) return
  if (result === 'saved') {
    ui.success({ title: t('header.ipfsSaveDoneTitle') })
  } else if (result === 'failed') {
    ui.error({
      title: t('header.ipfsDownloadFailedTitle'),
      content: saveErrorText(store.message),
    })
  }
}

/**
 * Приватная ссылка: сохранить расшифрованный файл на диск (рендер неприменим).
 * Save-диалог и санитизация имени из НЕДОВЕРЕННОЙ ссылки — на стороне Rust
 * (`name=/Users/u/.ssh/authorized_keys` иначе открыл бы диалог прямо в ~/.ssh);
 * источник передаём как 'local' | 'public', URL Rust собирает сам.
 */
async function openEncrypted(
  store: IpfsStore,
  target: IpfsTarget,
  secret: IpfsSecret,
  gateway: string,
  size: number | null,
  ui: IpfsDialogs
): Promise<void> {
  const source: IpfsGatewaySource = gateway === IPFS_GATEWAY ? 'public' : 'local'
  const progress = saveProgressWindow(ui)
  const result = await store.saveEncrypted(source, target.root, secret.key, secret.name, {
    sizeHint: size,
    onProgress: progress.onProgress,
  })
  progress.close()
  if (ui.active?.() === false) return
  if (result === 'saved') {
    ui.success({ title: t('header.ipfsSaveDoneTitle') })
  } else if (result === 'failed') {
    ui.error({
      title: t('header.ipfsSaveFailedTitle'),
      content: store.message ? t('common.technicalDetails', { message: store.message }) : '',
    })
  }
}

/** Сколько ждём свою ноду. Шлюз Kubo сам сдаётся через 30 с (504); запас — на холодный старт. */
const NODE_PROBE_TIMEOUT_MS = 45_000
/** Через столько окно ожидания объясняет, что поиск бывает долгим. */
const SLOW_HINT_MS = 8_000

/** Открыть IPFS-ссылку; `size` — размер из самой ссылки, если он там есть. */
export async function openIpfsViewer(
  target: IpfsTarget,
  secret: IpfsSecret | null,
  size: number | null = null,
  ui: IpfsDialogs = dialogs
): Promise<void> {
  const store = useIpfsStore()

  // Под Tor — сразу отказ, до consent/запуска ноды (см. шапку файла).
  if (torBlocked(store)) return

  // Веб/мобилка: нативного окна и локальной ноды нет. Вызов синхронный — вкладку
  // для показа браузер откроет, только пока идёт обработка клика.
  if (!store.available) {
    openIpfsInBrowser(target, secret, size, ui)
    return
  }

  const label = windowLabel(target)
  if (inFlight.has(label)) return
  inFlight.add(label)

  try {
    // Своя нода (с consent/установкой) или «ноды нет».
    const gateway = await store.resolveGateway()
    if (ui.active?.() === false || torBlocked(store)) return

    // Своей ноды нет (модуль не ставили или отказались) — как в вебе: узел
    // IPFS в окне приложения, приватный файл расшифровывается тут же.
    if (gateway === IPFS_GATEWAY) {
      openIpfsInBrowser(target, secret, size, ui)
      return
    }

    // Приватная (зашифрованная) ссылка: тянем шифртекст, расшифровываем в Rust,
    // сохраняем на диск. Рендер в окне тут неприменим (сырые байты — шифр).
    if (secret?.key) {
      await openEncrypted(store, target, secret, gateway, size, ui)
      return
    }

    await showFromNode(store, label, target, buildIpfsViewerUrl(target, gateway), size, ui)
  } catch (err) {
    console.error('[ipfs-viewer] ошибка открытия просмотрщика:', err)
  } finally {
    inFlight.delete(label)
  }
}

function viewerStatus(kind: IpfsViewerStatus['kind'], heading: string, detail: string) {
  return { kind, heading, detail }
}

/**
 * Окно просмотра — сразу, со страницей ожидания: нода ищет содержимое в сети
 * до полуминуты, а раньше окно появлялось только после этого, и казалось, что
 * ничего не происходит. Не нашлось — окно так и говорит. Раньше в таком случае
 * окно молча переходило на публичный шлюз, а тот теперь отвечает только
 * проверкой Cloudflare, которую окно пройти не может.
 */
async function showFromNode(
  store: IpfsStore,
  label: string,
  target: IpfsTarget,
  url: string,
  size: number | null,
  ui: IpfsDialogs
): Promise<void> {
  const title = `IPFS · ${target.root.slice(0, 12)}…`
  const searching = t('header.ipfsViewerSearching')
  const opened = await store.viewerStatus(
    label,
    title,
    viewerStatus('loading', searching, ipfsAddress(target)),
    true
  )
  // Окно с этим содержимым уже открыто — оно в фокусе.
  if (!opened) return

  // Окно ожидания закрыли — поиск больше не нужен.
  const closed = new AbortController()
  const slow = setTimeout(() => {
    void store
      .viewerStatus(
        label,
        title,
        viewerStatus('loading', searching, t('header.ipfsViewerSlow')),
        false
      )
      .then((shown) => shown || closed.abort())
  }, SLOW_HINT_MS)
  let probed: Awaited<ReturnType<typeof probeContent>>
  try {
    probed = await probeContent(url, NODE_PROBE_TIMEOUT_MS, closed.signal)
  } finally {
    clearTimeout(slow)
  }
  if (closed.signal.aborted) return

  if (!probed) {
    await store.viewerStatus(
      label,
      title,
      viewerStatus('error', t('header.ipfsViewerNotFound'), t('header.ipfsViewerNotFoundDetail')),
      false
    )
    return
  }

  // Последняя проверка непосредственно перед показом без прокси.
  if (ui.active?.() === false || torBlocked(store)) {
    await store.closeViewer(label)
    return
  }
  const mode = classify(probed.contentType, probed.contentDisposition, detectViewerOs())
  if (mode === 'download') {
    await store.closeViewer(label)
    await saveFile(
      store,
      'local',
      target,
      downloadFilename(target, probed.contentDisposition),
      size,
      ui
    )
    return
  }
  await store.openViewer(label, url, title, true)
}

function findIpfsTargetFromClick(
  e: MouseEvent
): { target: IpfsTarget; secret: IpfsSecret | null; size: number | null } | null {
  const start = e.target as HTMLElement | null
  const anchor = start?.closest?.('a')
  if (!anchor) return null
  // Сырой href важнее для scheme-формы (ipfs://…), .href — резолвнутый (path-форма).
  const raw = anchor.getAttribute('href') || ''
  const resolved = anchor.href || ''
  const target = parseIpfsLink(raw) || parseIpfsLink(resolved)
  if (!target) return null
  // Секрет (#key=..) берём из сырого href — резолвнутый может потерять фрагмент.
  const secret = parseIpfsSecret(raw) || parseIpfsSecret(resolved)
  return { target, secret, size: parseIpfsSize(raw) ?? parseIpfsSize(resolved) }
}

// Активность перехвата (по умолчанию — всегда). На embed-роутах модалки нет,
// поэтому там перехват выключаем, чтобы клик не «проваливался» без фидбека.
let isActive: () => boolean = () => true

function handleClick(e: MouseEvent): void {
  if (!isActive()) return
  // Только простой левый клик без модификаторов (Ctrl/Cmd-клик и пр. не трогаем).
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
    return
  }
  const found = findIpfsTargetFromClick(e)
  if (!found) return
  e.preventDefault()
  e.stopPropagation()
  void openIpfsViewer(found.target, found.secret, found.size)
}

/**
 * Вешает глобальный перехват IPFS-ссылок. `active` (по умолчанию true) позволяет
 * отключить перехват там, где нет singleton-модалки (embed-роуты) — иначе клик
 * был бы поглощён без визуального фидбека/зависал бы на неотрендеренной модалке.
 */
export function useIpfsLinks(active: () => boolean = () => true): void {
  isActive = active
  onMounted(() => {
    document.addEventListener('click', handleClick, true)
    // Подписка на события бэкенда + подтягивание статуса (no-op в вебе).
    if (isActive()) {
      useIpfsStore()
        .hydrate()
        .catch(() => {})
    }
  })
  onBeforeUnmount(() => document.removeEventListener('click', handleClick, true))

  // Tor включили при работающей ноде — гасим её: фоновые DHT/Bitswap-соединения
  // Kubo и узла в приложении идут в обход Tor и светят реальный IP, пока живы.
  const store = useIpfsStore()
  const nodeViewer = useIpfsNodeViewerStore()
  watch(
    () => store.torActive && store.status === 'running',
    (stop) => {
      if (stop) void store.stop({ remember: false })
    },
    { immediate: true }
  )
  watch(
    () => store.torActive,
    (on) => {
      if (!on) return
      nodeViewer.close()
      stopIpfsNode()
    },
    { flush: 'sync' }
  )
}
