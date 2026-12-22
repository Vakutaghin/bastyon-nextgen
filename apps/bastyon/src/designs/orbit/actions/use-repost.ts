import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQueryClient } from '@tanstack/vue-query'
import { useAuthStore } from '@/blockchain'
import { sendPost } from '@/features/posts/post-sender'
import { validatePost } from '@/features/posts/validate-post'
import { trackPendingPost } from '@/features/posts/pending-post'
import { isTxid } from '@/helpers/content/txid'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import { usePostsStore } from '@/stores/posts-store'

const publishing = new Set<string>()
export function useRepost(id: string, close: () => void) {
  const { t, locale } = useI18n()
  const auth = useAuthStore()
  const posts = usePostsStore()
  const owner = auth.getUserAddress
  const query = useQueryClient()
  const text = ref('')
  const sending = ref(false)
  const error = ref('')
  const post = computed(() => ({
    message: text.value.trim(),
    language: locale.value,
    txidRepost: id,
    settings: { f: '0' },
  }))
  const invalid = computed(() => validatePost(post.value))
  async function publish() {
    const key = owner + ':' + id
    if (
      !owner ||
      !auth.isUserAuthenticated ||
      auth.getUserAddress !== owner ||
      !isTxid(id) ||
      invalid.value ||
      sending.value ||
      publishing.has(key) ||
      posts.isPostDeleted(id)
    )
      return
    sending.value = true
    publishing.add(key)
    error.value = ''
    const payload = post.value
    try {
      const txid = await sendPost(payload)
      if (owner !== auth.getUserAddress) return
      trackPendingPost(payload, txid)
      appToast.success({ message: t('postMsg.publishSuccess') })
      close()
      void query.invalidateQueries({ queryKey: ['feed'] })
    } catch (e) {
      error.value = userErrorText(e, t('postMsg.errSendFailed'))
    } finally {
      sending.value = false
      publishing.delete(key)
    }
  }
  return { text, sending, error, invalid, publish }
}
