import { inject, provide, watch, shallowRef, ref, onScopeDispose, type InjectionKey } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { useTorStore } from '@/stores/tor-store'
import { useIpfsNodeViewerStore } from '@/stores/ipfs-node-viewer-store'
import { stopIpfsNode } from '@/helpers/ipfs/ipfs-node-loader'
import type { IpfsInput } from '@/helpers/ipfs/ipfs-link'
import type { DialogOptions } from '@/services/dialog-types'
import { openIpfsViewer, type IpfsDialogs } from '@/composables/use-ipfs-links'
import { useIpfsStore } from '@/stores/ipfs-store'

const key: InjectionKey<ReturnType<typeof createIpfs>> = Symbol('orbit-ipfs')

// Секрет и CID остаются вне маршрута и истории.
function createIpfs() {
  const { t } = useI18n()
  const auth = useAuthStore()
  const tor = useTorStore()
  const ipfs = useIpfsStore()
  const viewer = useIpfsNodeViewerStore()
  const question = shallowRef<DialogOptions>()
  const busy = ref(false)
  function cancel() {
    question.value?.onCancel?.()
    question.value = undefined
    busy.value = false
  }
  let session = 0
  function reset() {
    session++
    cancel()
    viewer.close()
    if (ipfs.modalOpen) {
      if (ipfs.modalPhase === 'progress') ipfs.cancelInstall()
      ipfs.closeModal()
    }
  }
  watch([() => auth.accountEpoch, () => auth.getUserAddress], reset, { flush: 'sync' })
  watch(
    () => tor.wantsTor,
    (on) => {
      if (on) {
        reset()
        stopIpfsNode()
      }
    },
    { flush: 'sync' }
  )
  watch(
    () => tor.wantsTor && ipfs.status === 'running',
    (stop) => {
      if (stop) void ipfs.stop({ remember: false })
    },
    { immediate: true }
  )
  onScopeDispose(reset)
  function show(options: DialogOptions) {
    cancel()
    question.value = options
    return {
      update(patch: Partial<DialogOptions>) {
        if (question.value === options) question.value = options = { ...options, ...patch }
      },
      destroy() {
        if (question.value === options) cancel()
      },
    }
  }
  const ui: IpfsDialogs = { confirm: show, error: show, info: show, success: show }
  async function accept() {
    if (busy.value) return
    const ok = question.value?.onOk
    busy.value = true
    try {
      await ok?.()
    } finally {
      if (question.value?.onOk === ok) question.value = undefined
      busy.value = false
    }
  }
  function open({ target, secret, size }: IpfsInput) {
    if (tor.wantsTor) {
      show({ title: t('header.ipfsTorBlockedTitle'), content: t('header.ipfsTorBlockedContent') })
      return
    }
    const started = session
    void openIpfsViewer(target, secret, size, { ...ui, active: () => started === session })
  }
  return { ipfs, ui, open, question, busy, cancel, accept, viewer }
}
export function provideIpfs() {
  provide(key, createIpfs())
}
export function useIpfsWindows() {
  return inject(key)!
}
export function useOpenIpfs() {
  return useIpfsWindows().open
}
