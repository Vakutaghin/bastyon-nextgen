import Hls, {
  type FragmentLoaderConstructor,
  type FragmentLoaderContext,
  type LoaderCallbacks,
  type LoaderConfiguration,
} from 'hls.js'
import { getActivePinia } from 'pinia'
import { computed, ref, watch } from 'vue'
import { readPeerTube } from '@/helpers/api/peertube-request'
import { routeUnknownWithoutStore } from '@/helpers/tor/tor-gate'
import { readConnection } from './network-quality'
import { useAppPreferencesStore } from '@/stores/app-preferences-store'
import { useTorStore } from '@/stores/tor-store'
import type { PeerVideoSource } from '@/helpers/api/peertube-url'
import type { HashTable, PeerExchange } from './peer-exchange'
import type { VideoTraffic } from './video-traffic'

async function loadHashes(url: string, signal: AbortSignal): Promise<HashTable | undefined> {
  for (const delay of [0, 2000, 8000]) {
    if (signal.aborted) return
    if (delay) {
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const timer = setTimeout(finish, delay)
        signal.addEventListener('abort', finish, { once: true })
      })
    }
    if (signal.aborted) return
    try {
      return await readPeerTube<HashTable | undefined>(url, { signal }, async (response) => {
        if (response.ok) return response.json()
        if (response.status >= 500 || response.status === 408 || response.status === 429)
          throw new Error('Temporary hash table failure')
        return undefined
      })
    } catch {
      // Сбой сети или чтения. HTTP-плеер работает независимо от этих попыток.
    }
  }
}

export function attachPeerTransport(
  hls: Hls,
  source: PeerVideoSource | undefined,
  traffic: VideoTraffic,
  video: HTMLVideoElement
) {
  const peerFragments = new WeakSet<FragmentLoaderContext['frag']>()
  hls.on(Hls.Events.FRAG_LOADED, (_, { frag }) => {
    if (peerFragments.delete(frag)) return
    traffic.serverBytes += frag.stats.loaded
    traffic.lastServer = performance.now()
  })
  if (!source || !window.RTCPeerConnection || !window.crypto?.subtle) return

  const pinia = getActivePinia()
  const tor = pinia && useTorStore(pinia)
  const prefs = pinia && useAppPreferencesStore(pinia)
  const suspended = ref(false)
  const pauseSharing = () => {
    suspended.value = true
  }
  const resumeSharing = () => {
    suspended.value = false
  }
  video.addEventListener('ended', pauseSharing)
  video.addEventListener('play', resumeSharing)
  const connection = readConnection()
  const networkType = ref(connection?.type)
  const receiveOnly = computed(
    () =>
      !prefs?.allowMobileVideoUpload &&
      networkType.value !== 'wifi' &&
      networkType.value !== 'ethernet'
  )
  const networkChanged = () => {
    networkType.value = connection?.type
  }
  connection?.addEventListener('change', networkChanged)
  const variants = new Map<string, string | undefined>()
  hls.on(Hls.Events.MANIFEST_LOADED, (_, { levels }) => {
    variants.clear()
    levels.forEach((level, index) =>
      variants.set(level.url, level.details ? undefined : 'V' + index)
    )
  })

  let exchange: PeerExchange | undefined
  const stop = watch(
    [() => tor?.wantsTor, suspended, receiveOnly],
    ([torEnabled, paused, consumeOnly], _old, cleanup) => {
      if ((torEnabled ?? routeUnknownWithoutStore()) || paused) return
      const controller = new AbortController()
      cleanup(() => {
        controller.abort()
        exchange?.destroy()
        exchange = undefined
      })
      // HTTP playback is independent of the optional module and the hash table.
      void Promise.all([import('./peer-exchange'), loadHashes(source.hashesUrl, controller.signal)])
        .then(([{ PeerExchange }, hashes]) => {
          if (!controller.signal.aborted && hashes && typeof hashes === 'object') {
            exchange = new PeerExchange(source, hashes, traffic, consumeOnly)
          }
        })
        .catch(() => {
          /* Continue with the existing HTTP loader. */
        })
    },
    { immediate: true, flush: 'sync' }
  )

  const HttpLoader = hls.config.loader as FragmentLoaderConstructor
  hls.config.fLoader = class extends HttpLoader {
    private readonly cancellation = new AbortController()
    private cancelPeer?: () => void

    override load(
      ctx: FragmentLoaderContext,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<FragmentLoaderContext>
    ) {
      const current = exchange
      const { frag, part, rangeStart, rangeEnd } = ctx
      const variant = hls.levels[frag.level]?.uri
      if (
        !current ||
        frag.type !== 'main' ||
        typeof frag.sn !== 'number' ||
        part ||
        frag.encrypted ||
        !variant ||
        !variants.has(variant)
      ) {
        super.load(ctx, config, callbacks)
        return
      }
      const range = rangeEnd ? String(rangeStart ?? 0) + '-' + (rangeEnd - 1) : undefined
      let segment
      try {
        segment = current.segment(variants.get(variant), frag.sn, ctx.url, range)
      } catch {
        current.destroy()
        exchange = undefined
      }
      if (!segment) {
        super.load(ctx, config, callbacks)
        return
      }
      const request = segment
      const start = performance.now()
      this.context = ctx
      this.cancelPeer = () => {
        this.stats.aborted = true
        callbacks.onAbort?.(this.stats, ctx, null)
      }
      void current
        .receive(request, this.cancellation.signal)
        .catch(() => undefined)
        .then((data) => {
          this.cancelPeer = undefined
          if (this.cancellation.signal.aborted) return
          if (data && current === exchange) {
            void current.remember(request, data, true).catch(() => {})
            const now = performance.now()
            this.stats.loading.start = start
            this.stats.loading.first = this.stats.loading.end = now
            this.stats.loaded = this.stats.total = data.byteLength
            traffic.peerBytes += data.byteLength
            traffic.lastPeer = now
            peerFragments.add(frag)
            callbacks.onProgress?.(this.stats, ctx, data, null)
            callbacks.onSuccess({ url: ctx.url, data }, this.stats, ctx, null)
            return
          }
          super.load(ctx, config, {
            ...callbacks,
            onProgress: (stats, context, chunk, details) => {
              // XHR provides the complete response here before the worker takes ownership.
              if (
                callbacks.onProgress &&
                chunk instanceof ArrayBuffer &&
                stats.total === chunk.byteLength
              ) {
                void current.remember(request, chunk, false).catch(() => {})
              }
              callbacks.onProgress?.(stats, context, chunk, details)
            },
            onSuccess: (response, stats, context, details) => {
              if (!callbacks.onProgress && response.data instanceof ArrayBuffer) {
                void current.remember(request, response.data, false).catch(() => {})
              }
              callbacks.onSuccess(response, stats, context, details)
            },
          })
        })
    }

    override abort() {
      this.cancellation.abort()
      const cancel = this.cancelPeer
      this.cancelPeer = undefined
      if (cancel) cancel()
      else super.abort()
    }

    override destroy() {
      this.cancellation.abort()
      this.cancelPeer = undefined
      super.destroy()
    }
  }
  hls.on(Hls.Events.DESTROYING, () => {
    stop()
    video.removeEventListener('ended', pauseSharing)
    video.removeEventListener('play', resumeSharing)
    connection?.removeEventListener('change', networkChanged)
  })
  return (value: boolean) => {
    suspended.value = value
  }
}
