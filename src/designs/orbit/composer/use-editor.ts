import { computed, onScopeDispose, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { usePostsStore } from '@/stores/posts-store'
import {
  usePostComposer,
  type UsePostComposerOptions,
} from '@/features/posts/composer/use-post-composer'
import { useComposerLabels } from '@/features/posts/composer/use-composer-labels'
import { useComposerFiles } from '@/features/posts/composer/use-composer-files'
import { useComposerInput } from '@/features/posts/composer/use-composer-input'
import { parsePoll } from '@/helpers/content/poll'

export interface EditorProps extends Omit<UsePostComposerOptions, 'onPublished'> {
  page?: boolean
  repostText?: string
}
export function useEditor(props: EditorProps, close: () => void) {
  const { t } = useI18n()
  const auth = useAuthStore()
  const posts = usePostsStore()
  const router = useRouter()
  const editor = usePostComposer({ ...props, onPublished: close })
  const { isEdit, isRepost, submitting, waitingForVideo, ownAddress, scheduledTime } = editor
  if (isRepost && props.repostText) editor.onMessageInput(props.repostText)
  const publishedPoll = isEdit ? parsePoll(props.source?.settings?.poll) : null
  const settingsOpen = ref(false)
  const clearing = ref(false)
  const labels = useComposerLabels(editor)
  const files = useComposerFiles(editor, true)
  const input = useComposerInput(editor)
  const title = computed(() =>
    t(
      isEdit
        ? 'postComposer.editTitle'
        : isRepost
          ? 'postComposer.repostTitle'
          : 'postComposer.title'
    )
  )
  const busy = computed(() => submitting.value || waitingForVideo.value)
  const missing = computed(() => posts.isPostDeleted(editor.repostId.value || editor.editId.value))
  const profile = computed(() =>
    auth.getUserProfile?.address === ownAddress ? auth.getUserProfile : null
  )
  const name = computed(() => profile.value?.name || auth.getCachedAccountName || ownAddress || '')
  // Окно может открываться над любым маршрутом, включая чтение поста.
  onScopeDispose(
    router.beforeEach(
      () => !busy.value || !auth.isUserAuthenticated || auth.getUserAddress !== ownAddress
    )
  )
  function beforeUnload(event: BeforeUnloadEvent) {
    if (!busy.value) return
    event.preventDefault()
    event.returnValue = true
  }
  window.addEventListener('beforeunload', beforeUnload)
  onScopeDispose(() => window.removeEventListener('beforeunload', beforeUnload))
  function publish() {
    if (!editor.canPublish.value || missing.value) return
    if (scheduledTime.value > 1 && scheduledTime.value * 1000 <= Date.now()) {
      settingsOpen.value = true
    }
    void editor.publish()
  }
  return {
    editor,
    files,
    input,
    labels,
    settingsOpen,
    clearing,
    title,
    busy,
    missing,
    publishedPoll,
    name,
    profile,
    publish,
  }
}
