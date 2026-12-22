// Трансформация URL изображений между доменами Bastyon

import { peertubeArchiveFor } from '@/helpers/api/peertube-archive'

import {
  migrateLegacyImageHost as migrate,
  resolveImageUrl as resolve,
} from '@nextgen/pocketnet/network'
export function migrateLegacyImageHost(url: string) {
  return migrate(url, peertubeArchiveFor)
}
export function resolveImageUrl(src?: string | null) {
  return resolve(src, peertubeArchiveFor)
}
