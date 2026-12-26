import { inlineImage } from './nomad-embeds'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RNS_CONFIG_PREFIX } from '@/blockchain/constants/storage'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { meshErrorCode } from '@/mesh/store/radio-common'
import { toBase64 } from '@/mesh/bytes'
import { parseMicron, micronDefaults } from '@/mesh/reticulum/micron'
import { nomadRequest } from '@/mesh/reticulum/rns-api'
import { useMeshErrorText, useCopy } from './use-mesh-page'

interface Status {
  address: string
  active: boolean
  posts?: string[]
  name?: string
}
interface Asset {
  path: string
  data: string
  size: number
}
export function useNomadSite() {
  const rns = useReticulumStore()
  const owner = rns.identityHash!
  const { t } = useI18n()
  const label = (key: string) => t('mesh.rns.nomad.' + key)
  const errorText = useMeshErrorText()
  const copy = useCopy()
  const key = RNS_CONFIG_PREFIX + 'SITE_' + rns.profile
  const state = ref<Status>()
  const name = ref(rns.config.displayName)
  const page = ref('>NomadNet\n')
  const board = ref(false)
  const restricted = ref(false)
  const allowed = ref('')
  const assets = ref<Asset[]>([])
  const error = ref('')
  const busy = ref(false)
  const notice = ref('')
  const allow = computed(() =>
    restricted.value
      ? allowed.value
          .trim()
          .split(/[\s,]+/)
          .filter(Boolean)
      : []
  )
  const valid = computed(
    () =>
      name.value.trim() &&
      page.value.trim() &&
      (!restricted.value ||
        (allow.value.length && allow.value.every((h) => /^[0-9a-f]{32}$/i.test(h))))
  )
  const preview = computed(() => parseMicron(page.value))
  const form = computed(() => micronDefaults(preview.value))
  const images = computed(() =>
    Object.fromEntries(
      assets.value
        .filter((a) => a.path.startsWith('/media/'))
        .map((a) => [':' + a.path, inlineImage(a.data) ?? ''])
    )
  )
  try {
    const draft = JSON.parse(localStorage.getItem(key) || 'null')
    if (draft) {
      name.value = draft.name
      page.value = draft.page
      board.value = draft.board
      restricted.value = draft.restricted
      allowed.value = draft.allowed
    }
  } catch {
    /* unavailable */
  }
  function saveDraft() {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          name: name.value,
          page: page.value,
          board: board.value,
          restricted: restricted.value,
          allowed: allowed.value,
        })
      )
      notice.value = label('draftSaved')
    } catch {
      error.value = label('unsaved')
    }
  }
  async function run(op: string) {
    if (busy.value || owner !== rns.identityHash) return
    if (
      op === 'publish' &&
      (!valid.value ||
        !window.confirm(
          label('confirmPublish') +
            ' ' +
            (restricted.value ? allow.value.join(', ') : label('public'))
        ))
    )
      return
    busy.value = true
    error.value = ''
    notice.value = ''
    try {
      state.value = await nomadRequest<Status>(
        owner,
        op,
        op === 'publish'
          ? {
              page: page.value,
              name: name.value,
              assets: assets.value,
              board: board.value,
              allow: allow.value,
            }
          : {}
      )
      if (op === 'publish') saveDraft()
    } catch (e) {
      error.value = errorText(meshErrorCode(e))
    } finally {
      busy.value = false
    }
  }
  async function add(event: Event) {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    input.value = ''
    error.value = ''
    for (const file of files) {
      const name = file.name
      const kind = /\.mu$/i.test(name)
        ? 'page'
        : /\.(webp|png|jpe?g)$/i.test(name)
          ? 'media'
          : 'file'
      const path = '/' + kind + '/' + name
      if (
        !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(name) ||
        name.includes('..') ||
        /\.allowed$/i.test(name) ||
        name === 'index.mu' ||
        assets.value.some((a) => a.path === path)
      ) {
        error.value = label('invalidAsset') + ' ' + name
        return
      }
      if (
        file.size > 2 * 1024 * 1024 ||
        assets.value.length >= 24 ||
        assets.value.reduce((n, a) => n + a.size, file.size) > 4194304
      ) {
        error.value = errorText('rns_response_too_large')
        return
      }
      try {
        const data = toBase64(new Uint8Array(await file.arrayBuffer()))
        if (kind === 'media' && !inlineImage(data)) throw Error()
        assets.value.push({ path, data, size: file.size })
        const link =
          kind === 'media' ? '`(' + name + '`:' + path + ')' : '`[' + name + '`:' + path + ']'
        if (!page.value.includes(link)) page.value += '\n' + link
      } catch {
        error.value = label('invalidAsset') + ' ' + name
        return
      }
    }
  }
  return {
    label,
    copy,
    name,
    page,
    board,
    restricted,
    allowed,
    assets,
    error,
    notice,
    busy,
    state,
    preview,
    form,
    images,
    valid,
    run,
    add,
    saveDraft,
  }
}
