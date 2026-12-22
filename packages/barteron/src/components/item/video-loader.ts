import {
  LoadStats,
  type Loader,
  type LoaderCallbacks,
  type LoaderConfiguration,
  type LoaderContext,
} from 'hls.js'
import { videoResource } from '../../api/resources'
import { marketFetch } from '../../runtime/context'

// Native HLS follows playlist links itself. Local clients must also check
// nested playlists and byte-range requests and cancel them on exit.
export class MarketVideoLoader implements Loader<LoaderContext> {
  context: LoaderContext | null = null
  stats = new LoadStats()
  private controller = new AbortController()
  private fetcher = marketFetch()
  abort() {
    this.stats.aborted = true
    this.controller.abort()
  }
  destroy() {
    this.abort()
    this.context = null
  }
  load(ctx: LoaderContext, _config: LoaderConfiguration, cb: LoaderCallbacks<LoaderContext>) {
    this.context = ctx
    this.stats.loading.start = performance.now()
    void this.read(ctx).then(
      ({ response, data, size }) => {
        if (this.stats.aborted) return
        this.stats.loading.end = performance.now()
        this.stats.loaded = this.stats.total = size
        cb.onSuccess({ url: ctx.url, data, code: response.status }, this.stats, ctx, response)
      },
      () => {
        if (!this.stats.aborted)
          cb.onError({ code: 0, text: 'video_unavailable' }, ctx, null, this.stats)
      }
    )
  }
  private async read(ctx: LoaderContext) {
    if (!videoResource(new URL(ctx.url))) throw new Error('invalid_video')
    const headers = new Headers()
    if (ctx.rangeEnd) headers.set('Range', `bytes=${ctx.rangeStart ?? 0}-${ctx.rangeEnd - 1}`)
    const response = await this.fetcher(ctx.url, { signal: this.controller.signal, headers })
    this.stats.loading.first = performance.now()
    if (!response.ok || (ctx.rangeEnd && response.status !== 206))
      throw new Error('video_unavailable')
    const bytes = await response.arrayBuffer()
    return {
      response,
      data: ctx.responseType === 'arraybuffer' ? bytes : new TextDecoder().decode(bytes),
      size: bytes.byteLength,
    }
  }
}
