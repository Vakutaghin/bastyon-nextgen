import { vi, beforeEach } from 'vitest'
import { computed, ref, type Ref } from 'vue'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import type { MentionUser } from '@/features/posts/comments/types'
import type { DisableReason } from '@/features/posts/comments/visibility'

const { sendNewComment, commentsStore, toast } = vi.hoisted(() => ({
  sendNewComment: vi.fn(async (..._args: unknown[]): Promise<string> => 'TXID'),
  commentsStore: { addPending: vi.fn(), replacePendingId: vi.fn(), removePending: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}))
vi.mock('@/i18n', () => ({ t: (k: string) => k, tn: (k: string, n: number) => `${k}:${n}` }))
vi.mock('@/services/toast/app-toast', () => ({ appToast: toast }))
vi.mock('@/helpers/common/haptics', () => ({ haptic: vi.fn() }))
vi.mock('@/helpers/common/post-title-resolver', () => ({
  resolvePostTitleFromPost: () => ({ title: 'T' }),
}))
const notificationsStore = vi.hoisted(() => ({ markAnswered: vi.fn() }))
vi.mock('@/stores', () => ({
  useCommentsStore: () => commentsStore,
  usePostsStore: () => ({ getPostByShareId: () => undefined }),
  useNotificationsStore: () => notificationsStore,
}))
vi.mock('@/features/posts/comments/comment-sender', () => ({ sendNewComment }))
const { uploadImage } = vi.hoisted(() => ({
  uploadImage: vi.fn(async (src: string): Promise<string> => `https://img.test/${src.slice(-3)}`),
}))
vi.mock('@/services/image-upload-service', () => ({ uploadImage }))
vi.mock('@/helpers/common/resize-image', () => ({
  fileToBase64: async (f: File) => `data:image/png;base64,${f.name}`,
  resizeImageBase64: async (src: string) => src,
}))

import { useCommentForm } from './use-comment-form'
import { commentDraftKey } from './comment-draft-storage'

interface FormSetup {
  allComments?: GetComment[] | null
  visibleCommentsCount?: number
  commentsCollapsed?: boolean
  disableReason?: DisableReason | null
  mentionUsers?: MentionUser[]
  refreshAllComments?: () => Promise<void>
  rootTextarea?: unknown
}

function form(setup: FormSetup = {}) {
  const repliesExpanded = ref<Record<string, boolean>>({})
  const allComments = ref(setup.allComments === undefined ? [] : setup.allComments) as Ref<
    GetComment[] | null
  >
  const visibleCommentsCount = ref(setup.visibleCommentsCount ?? 0)
  const commentsCollapsed = ref(setup.commentsCollapsed ?? false)
  const disableReason = ref<DisableReason | null>(setup.disableReason ?? null)
  const mentionUsers = ref<MentionUser[]>(setup.mentionUsers ?? [])
  const emitComment = vi.fn()
  const refreshAllComments = vi.fn(setup.refreshAllComments ?? (async () => {}))
  const postId = ref('POST')
  const currentUserAddress = ref('ME')
  const api = useCommentForm({
    postId,
    currentUserAddress,
    composerDisableReason: disableReason,
    allComments,
    visibleCommentsCount,
    commentsCollapsed,
    repliesExpanded,
    refreshAllComments,
    emitComment,
    rootMentionListRef: ref(null),
    mentionListRef: ref(null),
    rootReplyTextareaRef: ref(setup.rootTextarea ?? null),
    replyTextareaRef: ref(null),
    filteredMentionUsers: computed(() => mentionUsers.value),
  })
  return {
    api,
    postId,
    currentUserAddress,
    repliesExpanded,
    allComments,
    visibleCommentsCount,
    commentsCollapsed,
    disableReason,
    emitComment,
    refreshAllComments,
  }
}

const savedDraft = () => localStorage.getItem(commentDraftKey('ME', 'POST'))

/** Событие ввода с textarea, где курсор стоит в `pos` (по умолчанию — в конце). */
function inputEvent(value: string, pos = value.length): Event {
  const el = document.createElement('textarea')
  el.value = value
  el.setSelectionRange(pos, pos)
  return { target: el } as unknown as Event
}

function keydown(key: string, mods: Partial<KeyboardEvent> = {}) {
  const preventDefault = vi.fn()
  return {
    event: {
      key,
      ctrlKey: false,
      metaKey: false,
      preventDefault,
      ...mods,
    } as unknown as KeyboardEvent,
    preventDefault,
  }
}

const root = { id: 'c1', parentid: '', address: 'A', userprofile: { name: 'alice' } } as never
const reply = { id: 'r1', parentid: 'c1', address: 'B', userprofile: { name: 'bob' } } as never

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  sendNewComment.mockImplementation(async () => 'TXID')
  uploadImage.mockImplementation(async (src: string) => `https://img.test/${src.slice(-3)}`)
})

export {
  form,
  savedDraft,
  inputEvent,
  keydown,
  root,
  reply,
  sendNewComment,
  commentsStore,
  toast,
  notificationsStore,
  uploadImage,
}
