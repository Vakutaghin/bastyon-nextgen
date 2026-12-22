/**
 * NomadNet: узлы со страницами (доски, справочники, сервисы) и просмотр их
 * страниц. Страница приходит от узла по Link (rns_page) в разметке micron;
 * ссылки ведут на страницы этого и других узлов или в чат LXMF, ссылка с
 * полями отправляет форму, ссылка на `/file/…` скачивает файл (rns_download:
 * узел отдаёт его ресурсом, дальше системное окно «Сохранить как»).
 */
import { computed, ref, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { appToast } from '@/services/toast/app-toast'
import {
  DEFAULT_PAGE,
  micronDefaults,
  micronRequestData,
  parseMicron,
  resolveMicronUrl,
  setMicronChecked,
  type MicronForm,
  type MicronLine,
  type MicronPart,
} from '@/mesh/reticulum/micron'
import { rnsDownload, rnsPage } from '@/mesh/reticulum/rns-api'
import { meshErrorCode } from '@/mesh/store/radio-common'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshErrorText, useMeshOpenChat, useRnsPeerMeta } from './use-mesh-page'

export function useRnsNomad() {
  interface Visit {
    node: string
    path: string
    data?: Record<string, string>
  }

  const { t } = useI18n()
  const rns = useReticulumStore()
  const { nomadNodes } = storeToRefs(rns)
  const shown = computed(() => nomadNodes.value.slice(0, 50))
  const describe = useRnsPeerMeta()
  const errorText = useMeshErrorText()
  const { writeToLxmf } = useMeshOpenChat()

  const current = ref<Visit | null>(null)
  const history = ref<Visit[]>([])
  const lines = ref<MicronLine[]>([])
  const form = ref<MicronForm>({})
  const loading = ref(false)
  const error = ref<string | null>(null)
  const binary = ref(false)
  /** Имя файла, который сейчас скачивается. */
  const downloading = ref<string | null>(null)
  /** Ответ на устаревший запрос (ушли на другую страницу) не показывать. */
  let request = 0

  /** « 42%», пока ответ идёт ресурсом из нескольких частей. */
  const percentText = computed(() => {
    const tr = rns.transfer
    return tr && tr.total > 1 ? ` ${Math.floor((tr.received / tr.total) * 100)}%` : ''
  })

  function showPage(content: string, isBinary: boolean): void {
    binary.value = isBinary
    lines.value = isBinary ? [] : parseMicron(content)
    form.value = micronDefaults(lines.value)
  }

  const where = computed(() => {
    if (!current.value) return ''
    const { node, path } = current.value
    const name = nomadNodes.value.find((n) => n.dest === node)?.name
    return `${name || node.slice(0, 12)} · ${path}`
  })

  async function load(visit: Visit): Promise<void> {
    const mine = ++request
    current.value = visit
    loading.value = true
    error.value = null
    rns.transfer = null
    try {
      const page = await rnsPage(visit.node, visit.path, visit.data ?? {})
      if (mine !== request) return
      showPage(page.content, page.binary)
    } catch (e) {
      if (mine === request) error.value = meshErrorCode(e)
    } finally {
      if (mine === request) loading.value = false
    }
  }

  function open(visit: Visit): void {
    if (current.value) history.value = [...history.value, current.value]
    void load(visit)
  }

  function back(): void {
    const previous = history.value[history.value.length - 1]
    if (!previous) return
    history.value = history.value.slice(0, -1)
    void load(previous)
  }

  function reload(): void {
    if (current.value) void load(current.value)
  }

  function close(): void {
    request++
    current.value = null
    history.value = []
    lines.value = []
    loading.value = false
  }

  onScopeDispose(close)

  /** Имя файла из пути `/file/…` — до ответа узла, для подписи. */
  function fileNameOf(path: string): string {
    const last = path.split('/').pop() || 'file'
    try {
      return decodeURIComponent(last)
    } catch {
      return last
    }
  }

  async function download(node: string, path: string): Promise<void> {
    if (downloading.value) return
    const mine = request
    downloading.value = fileNameOf(path)
    rns.transfer = null
    try {
      const got = await rnsDownload(node, path)
      if (got.kind === 'saved') {
        appToast.success({ message: t('mesh.rns.nomad.saved', { name: got.name }) })
      } else if (got.kind === 'page' && mine === request) {
        // Вместо файла узел ответил страницей (обычно отказом) — показать её.
        request++
        if (current.value) history.value = [...history.value, current.value]
        current.value = { node, path }
        loading.value = false
        error.value = null
        showPage(got.content, got.binary)
      }
    } catch (e) {
      if (mine === request) appToast.error({ message: errorText(meshErrorCode(e)) })
    } finally {
      downloading.value = null
      if (mine === request) rns.transfer = null
    }
  }

  function follow(part: Extract<MicronPart, { kind: 'link' }>): void {
    const target = resolveMicronUrl(part.url, current.value?.node ?? null)
    if (!target) {
      appToast.error({ message: errorText('unsupported_link') })
      return
    }
    if (target.kind === 'anchor') return
    if (target.kind === 'lxmf') {
      void writeToLxmf(target.address, rns.peerName(target.address))
      return
    }
    if (target.path.startsWith('/file/')) {
      void download(target.node, target.path)
      return
    }
    const data = part.fields.length > 0 ? micronRequestData(part.fields, form.value) : undefined
    open({ node: target.node, path: target.path, data })
  }

  const addressInput = ref('')
  const typed = computed(() => {
    const target = resolveMicronUrl(addressInput.value, null)
    return target?.kind === 'page' ? target : null
  })

  function openByAddress(): void {
    if (!typed.value) return
    const { node, path } = typed.value
    addressInput.value = ''
    if (path.startsWith('/file/')) void download(node, path)
    else open({ node, path })
  }
  return {
    DEFAULT_PAGE,
    setMicronChecked,
    t,
    nomadNodes,
    shown,
    describe,
    errorText,
    current,
    history,
    lines,
    form,
    loading,
    error,
    binary,
    downloading,
    percentText,
    where,
    open,
    back,
    reload,
    close,
    download,
    follow,
    addressInput,
    typed,
    openByAddress,
  }
}
