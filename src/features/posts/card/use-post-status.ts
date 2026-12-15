import { computed, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Post } from './post-card.types'
import { usePendingPostsStore } from '@/stores/pending-posts-store'
import { formatDateTimeFull } from '@/helpers/common/date-formatter'
import { postVisibilityOf } from '@/helpers/content/post-visibility'

export function usePostStatus(props: { readonly post: Post }) {
  const { t } = useI18n()
  const scheduled = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  function update() {
    clearTimeout(timer)
    const delay = (props.post.scheduledAt ?? 0) - Date.now()
    scheduled.value = delay > 0
    if (scheduled.value) timer = setTimeout(update, Math.min(delay, 2147483647))
  }
  watch(() => props.post.scheduledAt, update, { immediate: true })
  onScopeDispose(() => clearTimeout(timer))
  /** Отложенный пост ждёт своего времени — пометка с датой, иначе «не опубликовано». */
  const pendingLabel = computed<string>(() =>
    props.post.scheduledAt && scheduled.value
      ? t('postMsg.txScheduled', {
          date: formatDateTimeFull(Math.floor(props.post.scheduledAt / 1000)),
        })
      : t('postMsg.txPending')
  )

  /** Убрать свой пост, не попавший в блок. */
  function dismissFailed(): void {
    if (!props.post.txFailed) return
    usePendingPostsStore().dismiss(String(props.post.txid || props.post.id))
  }

  const visibilityLabel = computed<string | null>(() => {
    const visibility = postVisibilityOf(props.post.settings?.f)
    return visibility === 'all' ? null : t(`postCard.visibility.${visibility}`)
  })

  return { pendingLabel, visibilityLabel, dismissFailed }
}
