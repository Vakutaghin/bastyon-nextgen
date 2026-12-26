import { computed, reactive, ref, shallowRef, watch, onBeforeUnmount, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { appToast } from '@/services/toast/app-toast'
import type { MeshAttachment } from '@/db/types'
import { meshAttachments } from '@/mesh/media'
import { splitForMesh } from '@/mesh/text'
import { utf8Length } from '@/mesh/bytes'
import { fitsLxmf, LXMF_FILES } from '@/mesh/relations'
import { useMessengerStore } from '../store'
import { useMeshVoice } from './use-mesh-voice'
import { routeCapabilities, withQuote } from './route-capabilities'

export function useRoutedDraft(
  room: () => string | null,
  text: Ref<string>,
  reply: Ref<string>,
  after: () => void
) {
  const store = useMessengerStore()
  const { t } = useI18n()
  const target = computed(() =>
    reply.value ? store.activeMessages.find((m) => m.id === reply.value) : undefined
  )
  const route = computed(() =>
    room() && room() === store.activeChatId ? store.activeMeshRoute : null
  )
  const options = computed(() => routeCapabilities(route.value, target.value))
  const quote = computed(() => !!reply.value && (!target.value || options.value.reply === 'quote'))
  const canQuote = computed(() => quote.value || (options.value.net === 'lxmf' && !!target.value))
  function insertQuote() {
    if (target.value && !target.value.deleted) text.value = withQuote(target.value, text.value)
    reply.value = ''
    after()
  }
  const files = shallowRef<MeshAttachment[]>([])
  const busy = ref(false)
  let epoch = 0
  let pinned: string | null = null
  let pickerRoute: string | null = null
  const voice = useMeshVoice({
    onRecorded: (v) => {
      files.value = [v]
    },
    onError: (e) =>
      appToast.error({
        message: t(e === 'codec2' ? 'mesh.chat.codecFailed' : 'mesh.chat.voiceUnsupported'),
      }),
  })
  function record() {
    if (busy.value || options.value.net !== 'lxmf' || files.value.length) return
    pinned = route.value?.meshId ?? null
    void voice.start()
  }
  function clear() {
    files.value = []
    pinned = null
  }
  function reset() {
    epoch++
    busy.value = false
    pickerRoute = null
    voice.cancel()
    voice.format.value = 'opus'
    clear()
  }
  onBeforeUnmount(reset)
  watch(room, reset, { flush: 'sync' })
  // Пока открыт системный выбор файла, сеть может поменяться.
  function picking() {
    pickerRoute = options.value.net === 'lxmf' ? (route.value?.meshId ?? null) : null
  }
  async function stage(list: File[], asFile = false, fromPicker = false) {
    const id = fromPicker ? pickerRoute : options.value.matrix ? null : route.value?.meshId
    pickerRoute = null
    if (!id && options.value.matrix && !files.value.length) return false
    if (busy.value || voice.encoding.value || voice.recording.value || files.value.length)
      return true
    if (!id?.startsWith('mesh:lx:')) {
      appToast.error({ message: t('mesh.chat.errors.not_supported') })
      return true
    }
    const run = epoch
    busy.value = true
    try {
      if (
        list.reduce((n, f) => n + (asFile || !f.type.startsWith('image/') ? f.size : 0), 0) >
        LXMF_FILES
      ) {
        appToast.error({ message: t('mesh.chat.errors.too_large') })
        return true
      }
      const converted = await meshAttachments(list, asFile)
      if (run === epoch) {
        pinned = id
        files.value = converted
      }
    } catch {
      appToast.error({ message: t('messenger.notSent') })
    } finally {
      if (run === epoch) busy.value = false
    }
    return true
  }
  const pending = computed(() => files.value.length > 0)
  const fileLabel = computed(() => files.value.map((a) => a.name).join(', '))
  const problem = computed(() => {
    if (pending.value && (options.value.net !== 'lxmf' || pinned !== route.value?.meshId))
      return 'mesh.chat.errors.not_supported'
    if (route.value?.blocked) return options.value.reason
    if (options.value.matrix) return ''
    const body = text.value.trim()
    if (pending.value && !fitsLxmf(body, files.value)) return 'mesh.chat.errors.too_large'
    if (
      pending.value
        ? utf8Length(body) > options.value.limit
        : !splitForMesh(body, options.value.limit)
    )
      return 'mesh.chat.tooLong'
    return ''
  })
  const counter = computed(() => {
    const { limit, reason, fileLimit } = options.value
    if (problem.value) return t(problem.value)
    if (!limit) return ''
    const body = text.value.trim()
    const parts = splitForMesh(body, limit)?.length ?? 0
    const bytes =
      parts > 1
        ? t('mesh.chat.parts', { n: parts }, parts)
        : t('mesh.chat.bytes', { used: utf8Length(body), limit })
    return bytes + ' - ' + t(reason, { limit: fileLimit })
  })
  const handles = computed(
    () =>
      !options.value.matrix ||
      pending.value ||
      busy.value ||
      voice.encoding.value ||
      quote.value ||
      voice.recording.value
  )
  const disabled = computed(
    () =>
      !!problem.value ||
      quote.value ||
      busy.value ||
      voice.encoding.value ||
      voice.recording.value ||
      (!pending.value && !text.value.trim())
  )
  async function submit() {
    const chatId = room(),
      id = route.value?.meshId
    if (!chatId || !id || disabled.value) return
    const run = epoch,
      body = text.value,
      originalReply = reply.value
    busy.value = true
    try {
      const ok = await store.sendMeshDraft(chatId, id, body.trim(), files.value, target.value)
      if (ok && epoch === run) {
        if (text.value === body) text.value = ''
        if (reply.value === originalReply) reply.value = ''
        clear()
        after()
      }
    } catch {
      appToast.error({ message: t('messenger.notSent') })
    } finally {
      if (run === epoch) busy.value = false
    }
  }
  preventReloadWhile(
    () => voice.encoding.value || busy.value || pending.value || voice.recording.value
  )
  return reactive({
    options,
    canQuote,
    insertQuote,
    handles,
    disabled,
    submit,
    stage,
    picking,
    pending,
    fileLabel,
    clear,
    counter,
    busy: computed(() => busy.value || voice.encoding.value),
    voice,
    selectFormat(value: typeof voice.format.value) {
      if (!voice.busy.value && !voice.recording.value && !pending.value) voice.format.value = value
    },
    record,
  })
}
export type RoutedDraft = ReturnType<typeof useRoutedDraft>
