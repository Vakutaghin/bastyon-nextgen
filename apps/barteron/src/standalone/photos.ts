import { imageResource } from '@nextgen/barteron/resources'
import { createImageUploader, photoUpload } from '@nextgen/pocketnet/network/images'
import { proxyPost } from '@nextgen/pocketnet/network'
import { proxies } from './rpc'

export function createPhotoUpload(owner: () => string | null, host: () => string) {
  const resolve = async (path: string) => {
    const server = proxies.find((s) => s.host === host())!
    return proxyPost(
      fetch,
      server,
      'peertube/' + path,
      { type: 'upload' },
      10000,
      undefined,
      async (response) => {
        const json = await response.json()
        if (!response.ok || !json.data) throw new Error('peertube_no_host')
        return json.data
      }
    )
  }
  const transport = (url: string, init: RequestInit) =>
    fetch(url, { ...init, credentials: 'omit', redirect: 'error' })
  return async (data: unknown) => {
    const user = owner()
    const check = () => {
      if (!user || owner() !== user) throw new Error('not_authenticated')
    }
    const uploader = createImageUploader({
      appFetch: (url, init) => {
        check()
        return transport(url, init)
      },
      resolvePeertubeHost: async () => {
        const best = await resolve('best')
        return typeof best === 'string' ? best : best.host
      },
      resolvePeertubeHosts: async () =>
        Object.values(await resolve('roys')).filter((s): s is string => typeof s === 'string'),
      serializeForm: (values) => new URLSearchParams(values).toString(),
      peertubeInstanceFetch: (server, path, init) => {
        check()
        if (!/^peertube\d+\.pocketnet\.app$/.test(server)) throw new Error('peertube_no_host')
        return transport('https://' + server + '/' + path, init)
      },
    })
    return photoUpload(check, uploader.uploadImage, imageResource)(data)
  }
}
