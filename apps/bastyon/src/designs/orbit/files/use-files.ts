import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { FileText, Image, Headphones, Film, FileArchive, FileLock2, File } from '@lucide/vue'
import { useAuthStore } from '@/blockchain'
import { useShareToChat } from '@/composables/use-share-to-chat'
import { useMyFiles } from '@/features/ipfs/use-my-files'
import { buildNameLink, buildShareLink } from '@/helpers/ipfs/ipfs-viewer'
import { formatFileSize } from '@/helpers/common/format-file-size'
import type { IpfsShare } from '@/stores/ipfs-store'
import type { OwnName } from '@/stores/ipns-names-store'
import { useIpfsWindows } from '../media/use-open-ipfs'

export function fileIcon(file: IpfsShare) {
  if (file.key) return FileLock2
  if (/\.(png|gif|jpe?g|webp|avif|heic)$/i.test(file.name)) return Image
  if (/\.(mp3|m4a|wav|flac|ogg)$/i.test(file.name)) return Headphones
  if (/\.(mp4|webm|mkv|mov)$/i.test(file.name)) return Film
  if (/\.(zip|rar|7z|tar|gz)$/i.test(file.name)) return FileArchive
  return /\.(pdf|docx?|md|txt)$/i.test(file.name) ? FileText : File
}

export function useFiles() {
  const { t } = useI18n()
  const { ipfs, ui } = useIpfsWindows()
  const auth = useAuthStore()
  const signedIn = computed(() => auth.isUserAuthenticated && !!auth.getUserAddress)
  const model = useMyFiles(ui)
  const { shareToChat, canShareToChat } = useShareToChat()
  const search = ref('')
  const browser = ref(false)
  const size = computed(() => formatFileSize(model.files.value.reduce((sum, f) => sum + f.size, 0)))
  const matches = (text: string) =>
    text.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())
  const list = computed(() => model.files.value.filter((f) => matches(f.name)))
  const links = computed(() =>
    model.permanent.value.filter(
      (e) => matches(model.targetOf(e)) || matches(buildNameLink(e.name))
    )
  )
  function fileMenu(file: IpfsShare) {
    return [
      ...(!file.key
        ? [{ id: 'name', label: t('myFiles.permanent.make'), disabled: model.naming.value }]
        : []),
      ...(model.canSendToService(file) ? [{ id: 'pin', label: t('myFiles.sendToService') }] : []),
      {
        id: 'check',
        label: t('myFiles.checkShare'),
        disabled: ipfs.torActive || model.node.value !== 'running' || model.checking.value,
      },
      { id: 'remove', label: t('myFiles.unshare') },
    ]
  }
  function act(file: IpfsShare, action: string) {
    if (action === 'name') void model.openPermanent(file)
    if (action === 'pin') void model.sendToService(file)
    if (action === 'check') void model.checkShare(file)
    if (action === 'remove') model.confirmUnshare(file)
  }
  function send(item: IpfsShare | OwnName) {
    if (!canShareToChat.value) return
    shareToChat(
      'cid' in item
        ? { link: buildShareLink(item), title: item.name, secret: !!item.key }
        : { link: buildNameLink(item.name), title: model.targetOf(item) }
    )
  }
  return {
    t,
    ipfs,
    signedIn,
    model,
    search,
    browser,
    size,
    list,
    links,
    fileMenu,
    act,
    send,
    canShareToChat,
  }
}
