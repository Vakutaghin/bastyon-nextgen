import type { KeyPair } from '@/blockchain/types/keys'
import { sendPost } from '@/features/posts/post-sender'
import { prefetchFeeUnspents } from '@/blockchain/core/transactions/unspents-manager'
import { logger } from '@/services/logger'
import { describeVideoUploadError, uploadErrorDetail } from '@/features/posts/use-composer-video'
import { uploadVideoName, uploadVideoToPeertube } from '@/services/peertube/peertube-video-service'
import { PeertubeUploadError } from '@/services/peertube/peertube-upload'
import {
  getInstanceVideoCover,
  renameInstanceVideo,
  saveVideoCover,
} from '@/services/peertube/peertube-videos'
import type {
  CompressOptions,
  CompressOutcome,
  CompressSkip,
} from '@/features/media/compress-for-upload'
import { type VideoCover, type VideoCoverState } from '@/features/media/video-cover'
import { firstFrame } from '@/features/media/video-frames'

const log = logger.scope('[video-uploads]')

export type VideoUploadStatus = 'compressing' | 'uploading' | 'done' | 'error'

export interface VideoUploadResult {
  pointer: string
  host: string
  uuid: string
  isAudio: boolean
}

/** Пост к ролику, как его заполнили в окне загрузки (заголовок — `title` ролика). */
export interface VideoPostDraft {
  message: string
  tags: string[]
  /** Набранный, но не добавленный тег: с ним пост тоже уйдёт. */
  tagInput: string
  /** Хэштеги текста, которые уже разобраны в теги (post-tags). */
  seenTags: string[]
  language: string
  /** Видимость: '0' все, '1' подписчики, '2' зарегистрированные, '3' платные подписчики. */
  visibility: string
  /** Отложенная публикация: unix-секунды (0 — сразу). */
  scheduledTime: number
}

/**
 * «Опубликовать»: none — не нажимали; waiting — пост уйдёт, когда ролик
 * загрузится; sending — уходит; error — не ушёл, причина в `postError`.
 */
export type VideoPostStatus = 'none' | 'waiting' | 'sending' | 'error'

export interface VideoUploadJob {
  id: string
  /** Адрес аккаунта, начавшего загрузку. */
  owner: string
  fileName: string
  size: number
  /** Название ролика: им же станет заголовок поста. */
  title: string
  status: VideoUploadStatus
  /** Проценты текущего шага (сжатия или загрузки). */
  progress: number
  /** Сжать на этом компьютере перед загрузкой. */
  compress: boolean
  /** Сжатие ждёт очереди: FFmpeg занят другим видео. */
  waiting: boolean
  /** Видео ушло без сжатия — почему (null — сжато или сжимать не просили). */
  compressSkipped: CompressSkip | null
  error: string
  result: VideoUploadResult | null
  startedAt: number
  /** Обложка ролика. */
  cover?: VideoCoverState
  post: VideoPostDraft
  postStatus: VideoPostStatus
  postError: string
}

export interface UploadAuthor {
  keyPair: KeyPair
  address: string
}

export interface JobRuntime {
  /** Ключи аккаунта, начавшего загрузку: ролик уходит в его канал. */
  author: UploadAuthor
  file: File
  /** Сжатый файл: при повторе загрузки второй раз не сжимаем. */
  uploadFile: File | null
  controller: AbortController | null
  /** Имя, под которым видео сейчас на сервере. */
  serverName: string
  cover: VideoCover | null
}

/** Подмена шагов в тестах. */
export interface VideoUploadsDeps {
  upload: typeof uploadVideoToPeertube
  rename: typeof renameInstanceVideo
  compress: (file: File, options: CompressOptions) => Promise<CompressOutcome>
  firstFrame: (file: File) => Promise<Blob | null>
  saveCover: typeof saveVideoCover
  serverCover: typeof getInstanceVideoCover
  send: typeof sendPost
  /** Монеты на комиссию поста — заранее, чтобы «Опубликовать» их не ждал. */
  prefetchFee: (address: string | null | undefined) => void
}

export const defaultDeps = (): VideoUploadsDeps => ({
  upload: uploadVideoToPeertube,
  rename: renameInstanceVideo,
  compress: async (file, options) =>
    (await import('@/features/media/compress-for-upload')).compressForUpload(file, options),
  firstFrame,
  saveCover: saveVideoCover,
  serverCover: getInstanceVideoCover,
  send: sendPost,
  prefetchFee: prefetchFeeUnspents,
})

export async function transferVideo(
  job: VideoUploadJob,
  rt: JobRuntime,
  deps: VideoUploadsDeps,
  onUploaded: () => void
): Promise<void> {
  const controller = new AbortController()
  rt.controller = controller
  job.error = ''

  try {
    let file = rt.uploadFile ?? rt.file
    if (job.compress && !rt.uploadFile) {
      job.status = 'compressing'
      job.progress = 0
      job.waiting = true
      const outcome = await deps.compress(rt.file, {
        signal: controller.signal,
        onStart: () => {
          if (rt.controller === controller) job.waiting = false
        },
        onProgress: (percent) => {
          if (rt.controller === controller) job.progress = Math.min(100, Math.round(percent))
        },
      })
      file = outcome.file
      rt.uploadFile = file
      job.compressSkipped = outcome.skipped
    }
    if (rt.controller !== controller) return

    const { author } = rt
    job.status = 'uploading'
    job.progress = 0
    // Название могут править прямо сейчас: недописанное («Н») сервер не
    // примет — тогда уходит имя файла, а название допишет commitTitle.
    const name = uploadVideoName(job.title, rt.file)
    rt.serverName = name
    const result = await deps.upload({
      file,
      name,
      keyPair: author.keyPair,
      address: author.address,
      signal: controller.signal,
      onProgress: (p) => {
        if (rt.controller === controller) job.progress = Math.min(100, Math.round(p.percent))
      },
    })
    if (rt.controller !== controller) return
    job.result = { ...result }
    job.status = 'done'
    job.progress = 100
    // Пост — уже скоро: монеты на комиссию заранее (окно открыто давно).
    deps.prefetchFee(job.owner)
    rt.cover?.attach({ host: result.host, uuid: result.uuid }, { audio: result.isAudio })
    onUploaded()
  } catch (error) {
    if (rt.controller !== controller) return
    if (error instanceof PeertubeUploadError && error.cancelled) return
    // error, а не warn: так причина попадёт в сведения для поддержки.
    log.error('upload failed:', uploadErrorDetail(error))
    job.error = describeVideoUploadError(error)
    job.status = 'error'
    job.waiting = false
  } finally {
    if (rt.controller === controller) rt.controller = null
  }
}
