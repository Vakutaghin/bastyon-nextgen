import { appFetch } from '@/helpers/api/request'
import { resolvePeertubeHost, resolvePeertubeHosts } from '@/services/peertube/peertube-host'
import { peertubeInstanceFetch, serializeForm } from '@/services/peertube/peertube-instance'

import { createImageUploader } from '@nextgen/pocketnet/network/images'
export * from '@nextgen/pocketnet/network/images'

export const {
  uploadImages,
  uploadImage,
  DEFAULT_IMAGE_PROVIDERS,
  resetImageUploadSessionForTests,
  peertubeImageProvider,
  up1ImageProvider,
} = createImageUploader({
  appFetch,
  resolvePeertubeHost,
  resolvePeertubeHosts,
  peertubeInstanceFetch,
  serializeForm,
})
