// «Мои файлы»: что аккаунт опубликовал в IPFS с этого компьютера, раздаются ли
// эти файлы сейчас, где их копии на удалённом сервисе и постоянные ссылки на них.
import { userErrorText } from '@/helpers/common/user-error'
import { computed, onBeforeUnmount, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue'
import { dialogs } from '@/services/dialogs'
import { t } from '@/i18n'
import { useAuthStore } from '@/blockchain'
import { appToast } from '@/services/toast/app-toast'
import { copyText } from '@/helpers/common/clipboard'
import { buildNameLink, buildNameValue, buildShareLink } from '@/helpers/ipfs/ipfs-viewer'
import { useIpfsShare, type ShareKind } from '@/composables/use-ipfs-share'
import { tauriInvoke } from '@/stores/ipfs/bridge'
import { useIpfsStore, type IpfsShare, type RemotePinStatus } from '@/stores/ipfs-store'
import { BlockedByTorError, useIpnsNamesStore, type OwnName } from '@/stores/ipns-names-store'

/** Пока сервис копирует файлы, статусы обновляются так часто. */
const REMOTE_POLL_MS = 15_000

/** Раздаёт ли компьютер файлы прямо сейчас. */
export type NodeState = 'running' | 'starting' | 'stopped' | 'missing'

export interface MyFiles {
  available: boolean
  load: () => Promise<void>
  loadFailed: Ref<boolean>
  loading: Ref<boolean>
  files: ComputedRef<IpfsShare[]>
  node: ComputedRef<NodeState>
  remoteConfigured: ComputedRef<boolean>
  sharing: Ref<boolean>
  remoteStatus: (file: IpfsShare) => RemotePinStatus | null
  /** Файла на сервисе нет или сервис его не сохранил — можно отправить (снова). */
  canSendToService: (file: IpfsShare) => boolean
  share: (kind: ShareKind) => Promise<void>
  checkShare: (file: IpfsShare) => Promise<void>
  checking: Ref<boolean>
  copyLink: (file: IpfsShare) => Promise<void>
  confirmUnshare: (file: IpfsShare) => void
  sendToService: (file: IpfsShare) => Promise<void>
  startNode: () => Promise<void>
  openRemoteSettings: () => void
  /** Постоянные ссылки аккаунта. */
  permanent: ComputedRef<OwnName[]>
  /** Открытая в диалоге постоянная ссылка. */
  dialog: Ref<OwnName | null>
  /** Создаётся или переводится постоянная ссылка. */
  naming: Ref<boolean>
  /** Публичные файлы: на них может вести постоянная ссылка. */
  publicFiles: ComputedRef<IpfsShare[]>
  /** Постоянная ссылка, которая ведёт на этот файл. */
  permanentOf: (file: IpfsShare) => OwnName | undefined
  /** Куда ведёт постоянная ссылка: имя файла или что есть. */
  targetOf: (entry: OwnName) => string
  /** Есть ли ещё файл, на который ведёт ссылка. */
  targetShared: (entry: OwnName) => boolean
  openPermanent: (file: IpfsShare) => Promise<void>
  copyPermanent: (entry: OwnName) => Promise<void>
  pointPermanent: (entry: OwnName, file: IpfsShare) => Promise<void>
}

function failed(key: string, e: unknown): void {
  appToast.error({ message: t(key), description: userErrorText(e, '') || undefined })
}

export function useMyFiles(
  ui: Pick<typeof dialogs, 'confirm' | 'error' | 'success'> = dialogs
): MyFiles {
  const ipfs = useIpfsStore()
  const names = useIpnsNamesStore()
  const auth = useAuthStore()
  const { share: publish, sharing } = useIpfsShare(ui)
  let generation = 0
  const loadFailed = ref(false)
  const loading = ref(true)
  const account = computed(() => (auth.isUserAuthenticated ? (auth.address ?? '') : ''))

  const files = computed(() => (ipfs.sharesAccount === account.value ? ipfs.shares : []))
  const remoteConfigured = computed(() => ipfs.pinServiceConfigured)
  const node = computed<NodeState>(() => {
    if (ipfs.status === 'running') return 'running'
    if (ipfs.busy) return 'starting'
    return ipfs.installed ? 'stopped' : 'missing'
  })

  async function refreshRemote(): Promise<void> {
    if (account.value && ipfs.pinServiceConfigured && !ipfs.torActive)
      await ipfs.refreshShareStatus(account.value)
  }

  async function load(): Promise<void> {
    const request = ++generation
    naming.value = false
    loadFailed.value = false
    if (!ipfs.available || !account.value) {
      loading.value = false
      return
    }
    loading.value = true
    names.use(account.value)
    try {
      await Promise.all([ipfs.hydrate(), ipfs.refreshPinService(), ipfs.loadShares(account.value)])
    } catch (e) {
      if (generation !== request) return
      loadFailed.value = true
      failed('myFiles.loadFailed', e)
    } finally {
      if (generation === request) loading.value = false
    }
    if (generation !== request) return
    // Имена с других устройств и свежие значения своих — фоном.
    names.sync().catch((e: unknown) => console.warn('[ipns] sync failed:', e))
    await refreshRemote()
  }

  // Пока сервис дотягивает файлы, их статус меняется сам — опрашиваем.
  let poll: ReturnType<typeof setInterval> | null = null
  const copying = computed(
    () =>
      account.value &&
      !ipfs.torActive &&
      remoteConfigured.value &&
      Object.values(ipfs.remoteStatus).some((s) => s === 'queued' || s === 'pinning')
  )
  watch(
    copying,
    (active) => {
      if (active && !poll) poll = setInterval(() => void refreshRemote(), REMOTE_POLL_MS)
      if (!active && poll) {
        clearInterval(poll)
        poll = null
      }
    },
    { immediate: true }
  )

  onMounted(() => void load())
  watch(account, () => {
    dialog.value = null
    void load()
  })
  watch(remoteConfigured, (configured) => {
    if (configured && !loading.value) void refreshRemote()
  })
  onBeforeUnmount(() => {
    generation++
    if (poll) clearInterval(poll)
  })

  async function share(kind: ShareKind): Promise<void> {
    const shared = await publish(kind)
    if (shared.length) await refreshRemote()
  }

  const checking = ref(false)
  async function checkShare(file: IpfsShare): Promise<void> {
    if (ipfs.torActive) return ipfs.showTorBlocked()
    const owner = account.value
    if (!owner || checking.value || node.value !== 'running') return
    const request = generation
    checking.value = true
    try {
      const result = await tauriInvoke<{
        pinned: boolean
        readable: boolean
        peers: number
        lan: boolean
      }>('ipfs_check_share', { account: owner, cid: file.cid })
      if (request !== generation || owner !== account.value || ipfs.torActive) return
      const ok = result.pinned && result.readable
      const show = ok ? ui.success : ui.error
      show({
        title: t('myFiles.checkShare'),
        content: [
          t(ok ? 'myFiles.localReady' : 'myFiles.localMissing'),
          t(result.lan ? 'myFiles.lanReady' : 'myFiles.lanMissing'),
          t('myFiles.connections', { n: result.peers }),
        ].join(' '),
      })
    } catch {
      if (request === generation && owner === account.value)
        ui.error({ title: t('myFiles.checkFailed') })
    } finally {
      checking.value = false
    }
  }

  async function copyLink(file: IpfsShare): Promise<void> {
    const copied = await copyText(buildShareLink(file))
    if (copied) appToast.success({ message: t('myFiles.linkCopied') })
    else appToast.error({ message: t('myFiles.copyFailed') })
  }

  function confirmUnshare(file: IpfsShare): void {
    const owner = account.value
    const request = generation
    ui.confirm({
      title: t('myFiles.unshareTitle', { name: file.name }),
      content: t(
        ipfs.pinServiceConfigured ? 'myFiles.unshareContentRemote' : 'myFiles.unshareContent'
      ),
      okText: t('myFiles.unshare'),
      danger: true,
      cancelText: t('common.cancel'),
      onOk: async () => {
        try {
          if (!owner || owner !== account.value || generation !== request) return
          await ipfs.unshare(owner, file.cid)
        } catch (e) {
          failed('myFiles.unshareFailed', e)
        }
      },
    })
  }

  async function sendToService(file: IpfsShare): Promise<void> {
    if (ipfs.torActive) return ipfs.showTorBlocked()
    const request = generation
    const ok = await ipfs.pinRemote(file.cid)
    if (request !== generation) return
    if (!ok) {
      appToast.error({ message: t('myFiles.remote.failed') })
      return
    }
    await refreshRemote()
  }

  const permanent = computed(() => (names.account === account.value ? names.names : []))
  const dialog = ref<OwnName | null>(null)
  const naming = ref(false)
  const publicFiles = computed(() => files.value.filter((f) => !f.key))

  const permanentOf = (file: IpfsShare): OwnName | undefined => {
    const value = buildNameValue(file)
    return permanent.value.find((n) => n.value === value)
  }

  const shareOf = (entry: OwnName): IpfsShare | undefined =>
    files.value.find((f) => buildNameValue(f) === entry.value)

  /** Имя файла из пути `/ipfs/<cid>/<имя>`; без имени — CID. */
  function targetOf(entry: OwnName): string {
    const share = shareOf(entry)
    if (share) return share.name
    const [, , cid = '', ...rest] = entry.value.split('/')
    return rest.join('/') || cid
  }

  async function openPermanent(file: IpfsShare): Promise<void> {
    if (file.key || naming.value) return
    const request = generation
    const existing = permanentOf(file)
    if (existing) {
      dialog.value = existing
      return
    }
    naming.value = true
    try {
      const created = await names.create(buildNameValue(file))
      if (generation === request) dialog.value = created
    } catch (e) {
      if (generation === request && !(e instanceof BlockedByTorError)) {
        failed('myFiles.permanent.createFailed', e)
      }
    } finally {
      if (generation === request) naming.value = false
    }
  }

  async function copyPermanent(entry: OwnName): Promise<void> {
    const copied = await copyText(buildNameLink(entry.name))
    if (copied) appToast.success({ message: t('myFiles.permanent.copied') })
    else appToast.error({ message: t('myFiles.copyFailed') })
  }

  async function pointPermanent(entry: OwnName, file: IpfsShare): Promise<void> {
    if (file.key || naming.value) return
    const request = generation
    naming.value = true
    try {
      const updated = await names.point(entry.index, buildNameValue(file))
      if (generation !== request) return
      dialog.value = updated
      appToast.success({ message: t('myFiles.permanent.updated', { name: file.name }) })
    } catch (e) {
      if (generation === request && !(e instanceof BlockedByTorError)) {
        failed('myFiles.permanent.updateFailed', e)
      }
    } finally {
      if (generation === request) naming.value = false
    }
  }

  return {
    available: ipfs.available,
    load,
    loadFailed,
    loading,
    files,
    node,
    remoteConfigured,
    sharing,
    remoteStatus: (file) => ipfs.remoteStatus[file.cid] ?? null,
    // Раньше кнопка пропадала и после «сервис не сохранил файл» — повторить
    // было нечем, хотя чаще всего сервис просто не застал компьютер в сети.
    canSendToService: (file) =>
      ipfs.pinServiceConfigured && [undefined, 'failed'].includes(ipfs.remoteStatus[file.cid]),
    share,
    copyLink,
    checking,
    checkShare,
    confirmUnshare,
    sendToService,
    startNode: async () => {
      if (ipfs.torActive) return ipfs.showTorBlocked()
      await ipfs.enable()
    },
    openRemoteSettings: () => (ipfs.torActive ? ipfs.showTorBlocked() : ipfs.openPinConfig()),
    permanent,
    dialog,
    naming,
    publicFiles,
    permanentOf,
    targetOf,
    targetShared: (entry) => !!shareOf(entry),
    openPermanent,
    copyPermanent,
    pointPermanent,
  }
}
