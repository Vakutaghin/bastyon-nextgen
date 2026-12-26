import { computed, ref, onScopeDispose, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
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
import { nomadRequest, type RnsDownload } from '@/mesh/reticulum/rns-api'
import { meshErrorCode } from '@/mesh/store/radio-common'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { useMeshErrorText, useMeshOpenChat, useCopy } from './use-mesh-page'
import { nomadLibrary, preference, urlOf, type Visit } from './nomad-library'
import { useEmbeds } from './nomad-embeds'

type Navigation = Visit & { data?: Record<string, string> }
export function useRnsNomad() {
  const { t } = useI18n()
  const label = (key: string) => t('mesh.rns.nomad.' + key)
  const rns = useReticulumStore()
  const errorText = useMeshErrorText()
  const copy = useCopy()
  const { writeToLxmf } = useMeshOpenChat()
  const owner = () => rns.identityHash
  const { library, unsaved, clear, setSite, remember, cached, bookmark } = nomadLibrary(
    () => rns.profile
  )
  const query = ref('')
  const selected = ref('')
  const prefs = ref(preference())
  const showIgnored = ref(false)
  const addressInput = ref('')
  const tab = ref<'sites' | 'bookmarks' | 'recent' | 'rooms' | 'site'>('sites')
  const roomLink = ref('')
  const shown = computed(() => {
    const sites = library.value.sites
    const nodes = new Map(rns.nomadNodes.map((n) => [n.dest, n.name]))
    for (const node of Object.keys(sites)) if (!nodes.has(node)) nodes.set(node, null)
    return [...nodes]
      .map(([dest, name]) => ({
        dest,
        name: sites[dest]?.name || name || dest.slice(0, 12),
        trust: sites[dest]?.trust,
      }))
      .filter(
        (n) =>
          (showIgnored.value || n.trust !== 'ignored') &&
          (n.name + ' ' + n.dest).toLowerCase().includes(query.value.toLowerCase().trim())
      )
      .sort((a, b) => Number(b.trust === 'trusted') - Number(a.trust === 'trusted'))
  })
  function edit(node: string) {
    selected.value = selected.value === node ? '' : node
    prefs.value = { ...(library.value.sites[node] ?? preference()) }
  }
  function apply() {
    setSite(selected.value, prefs.value)
    selected.value = ''
    if (current.value) {
      if (ignored(current.value.node)) close()
      else reload()
    }
  }
  const current = ref<Visit | null>(null)
  const history = ref<Visit[]>([])
  const future = ref<Visit[]>([])
  const viewer = ref<{ position: () => number; restore: (pos: number, anchor: string) => void }>()
  const form = ref<MicronForm>({})
  const lines = ref<MicronLine[]>([])
  const source = ref('')
  const loading = ref(false)
  const binary = ref(false)
  const offline = ref(false)
  const error = ref('')
  const identify = (node: string) => library.value.sites[node]?.identify === true
  const ignored = (node: string) => library.value.sites[node]?.trust === 'ignored'
  const embeds = useEmbeds(owner, identify, () => form.value)
  const { images, partials, failed } = embeds
  const prompt = ref<Visit | null>(null)
  const free = ref<number | null>(null)
  const downloading = ref('')
  const retry = ref<Visit | null>(null)
  const percentText = computed(() => {
    const tr = rns.transfer
    return tr && tr.total > 1 ? ' ' + Math.floor((tr.received / tr.total) * 100) + '%' : ''
  })
  let generation = 0
  let token = ''
  function cancel() {
    if (token && owner()) void nomadRequest(owner()!, 'cancel', { token }).catch(() => {})
    prompt.value = null
    token = ''
    downloading.value = ''
  }
  function reset() {
    generation++
    embeds.reset()
    source.value = ''
    lines.value = []
    form.value = {}
    error.value = ''
    binary.value = false
    loading.value = false
    offline.value = false
    selected.value = ''
    prompt.value = null
  }
  function close() {
    cancel()
    reset()
    history.value = []
    future.value = []
    current.value = null
    addressInput.value = ''
    retry.value = null
  }
  onScopeDispose(close)
  watch(owner, () => {
    close()
    tab.value = 'sites'
    roomLink.value = ''
    query.value = ''
    prefs.value = preference()
  })
  function show(content: string, isBinary: boolean, scroll = 0, anchor = '') {
    binary.value = isBinary
    source.value = isBinary ? '' : content
    lines.value = parseMicron(source.value)
    form.value = micronDefaults(lines.value)
    const id = generation
    if (current.value && library.value.sites[current.value.node]?.auto && !offline.value) {
      for (const line of lines.value)
        if (line.kind === 'image' || line.kind === 'partial') fetchEmbed(line)
    }
    void nextTick(() => {
      if (id === generation) viewer.value?.restore(scroll, anchor)
    })
  }
  function fetchEmbed(line: Extract<MicronLine, { kind: 'partial' | 'image' }>, manual = false) {
    const v = current.value
    if (v && !rns.offlineNomad && !ignored(v.node)) void embeds.fetchPart(v, line, manual)
  }
  function capture() {
    return current.value ? { ...current.value, scroll: viewer.value?.position() ?? 0 } : null
  }
  async function load(visit: Navigation, preferCache = false) {
    reset()
    const mine = generation
    const { node, data } = visit
    const [path = DEFAULT_PAGE, anchor = ''] = visit.path.split('#')
    const v = { node, path }
    current.value = v
    addressInput.value = urlOf(v)
    if (ignored(node)) {
      error.value = label('ignored')
      return
    }
    const local = data ? undefined : cached(v)
    if (rns.offlineNomad && local === undefined) {
      error.value = errorText('rns_not_running')
      return
    }
    if ((preferCache || rns.offlineNomad) && local !== undefined) {
      offline.value = true
      show(local, false, visit.scroll, anchor)
      return
    }
    loading.value = true
    rns.transfer = null
    try {
      const page = await nomadRequest<{ content: string; binary: boolean }>(owner()!, 'page', {
        node,
        path,
        data: data ?? {},
        identify: identify(node),
      })
      if (mine !== generation) return
      if (!data && !page.binary) remember(v, page.content)
      show(page.content, page.binary, visit.scroll, anchor)
    } catch (e) {
      if (mine !== generation) return
      if (local !== undefined) {
        offline.value = true
        show(local, false, visit.scroll, anchor)
      } else error.value = errorText(meshErrorCode(e))
    } finally {
      if (mine === generation) loading.value = false
    }
  }
  function push() {
    const last = capture()
    if (last) history.value = [...history.value, last].slice(-80)
    future.value = []
  }
  function open(v: Navigation, local = false) {
    push()
    void load(v, local)
  }
  function move(previous: boolean) {
    const from = previous ? history : future
    const to = previous ? future : history
    const last = capture()
    const v = from.value.pop()
    if (v && last) {
      to.value.push(last)
      void load(v, true)
    }
  }
  function back() {
    move(true)
  }
  function reload() {
    if (current.value) void load(current.value)
  }
  async function ask(v: Visit) {
    if (rns.offlineNomad) return
    if (ignored(v.node) || downloading.value) return
    prompt.value = v
    free.value = null
    retry.value = null
    const mine = generation
    try {
      const got = await nomadRequest<{ free: number }>(owner()!, 'space')
      if (mine === generation) free.value = got.free
    } catch (e) {
      if (mine === generation) {
        prompt.value = null
        error.value = errorText(meshErrorCode(e))
      }
    }
  }
  async function download(node: string, path: string) {
    if (downloading.value || ignored(node)) return
    const id = (token = crypto.randomUUID())
    const mine = generation
    prompt.value = null
    downloading.value = path.split('/').pop() || 'file'
    rns.transfer = null
    try {
      const got = await nomadRequest<RnsDownload>(owner()!, 'download', {
        node,
        path,
        token: id,
        identify: identify(node),
      })
      if (token !== id) return
      if (got.kind === 'saved')
        appToast.success({ message: t('mesh.rns.nomad.saved', { name: got.name }) })
      else if (got.kind === 'page' && mine === generation) {
        push()
        reset()
        current.value = { node, path }
        addressInput.value = urlOf(current.value)
        show(got.content, got.binary)
      }
    } catch (e) {
      if (token === id) {
        retry.value = { node, path }
        appToast.error({ message: errorText(meshErrorCode(e)) })
      }
    } finally {
      if (id === token) {
        downloading.value = ''
        token = ''
        if (mine === generation) rns.transfer = null
      }
    }
  }
  function follow(part: Extract<MicronPart, { kind: 'link' }>) {
    if (rns.offlineNomad && !part.url.startsWith('#')) {
      const target = resolveMicronUrl(part.url, current.value?.node ?? null)
      if (target?.kind === 'page' && !part.fields.length && cached(target) !== undefined)
        open(target, true)
      else appToast.error({ message: errorText('rns_not_running') })
      return
    }
    if (/^rrc(?:\.hub\.session)?@|^rrc:\/\//i.test(part.url)) {
      roomLink.value = part.url
      tab.value = 'rooms'
      return
    }
    if (part.url.startsWith('p:')) {
      const target = lines.value.find(
        (l) => l.kind === 'partial' && l.fields.includes('pid=' + part.url.slice(2))
      )
      if (target?.kind === 'partial') fetchEmbed(target, true)
      return
    }
    const target = resolveMicronUrl(part.url, current.value?.node ?? null)
    if (!target) {
      appToast.error({ message: errorText('unsupported_link') })
      return
    }
    if (target.kind === 'anchor') {
      viewer.value?.restore(0, target.name)
      return
    }
    if (target.kind === 'lxmf') {
      void writeToLxmf(target.address, rns.peerName(target.address))
      return
    }
    if (target.path.startsWith('/file/')) {
      void ask(target)
      return
    }
    const data = part.fields.length ? micronRequestData(part.fields, form.value) : undefined
    if (
      data &&
      target.node !== current.value?.node &&
      !window.confirm(label('sendTo') + ' ' + target.node)
    )
      return
    open({ ...target, data })
  }
  const typed = computed(() => resolveMicronUrl(addressInput.value, current.value?.node ?? null))
  function openByAddress() {
    if (typed.value?.kind === 'page')
      follow({
        kind: 'link',
        url: addressInput.value,
        text: '',
        fields: [],
        style: { fg: null, bg: null, italic: false, bold: false, underline: false },
      })
  }
  return {
    t,
    label,
    copy,
    rns,
    errorText,
    library,
    unsaved,
    clear,
    bookmark,
    urlOf,
    query,
    shown,
    selected,
    edit,
    prefs,
    apply,
    showIgnored,
    tab,
    roomLink,
    DEFAULT_PAGE,
    open,
    back,
    move,
    reload,
    close,
    current,
    history,
    future,
    addressInput,
    typed,
    openByAddress,
    viewer,
    source,
    lines,
    form,
    setMicronChecked,
    images,
    partials,
    failed,
    fetchEmbed,
    loading,
    offline,
    binary,
    error,
    follow,
    ask,
    free,
    prompt,
    cancel,
    download,
    downloading,
    retry,
    percentText,
  }
}
