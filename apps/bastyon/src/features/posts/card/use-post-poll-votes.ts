// Голоса опроса под постом: итоги по корневым комментариям, свой голос (в том
// числе ещё не подтверждённый сетью) и отправка голоса. Формат — helpers/content/poll.ts.
import { userErrorText } from '@/helpers/common/user-error'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, type Ref } from 'vue'

import { useAuthStore } from '@/blockchain'
import { appToast } from '@/services/toast/app-toast'
import { tallyVotes, type PostPoll } from '@/helpers/content/poll'
import { t } from '@/i18n'
import { usePollVotesStore } from '@/stores/poll-votes-store'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import { fetchComments } from '@/features/posts/comments/helpers/fetch-comments'
import { sendPollVote } from '@/features/posts/comments/comment-sender'

/** Пока свой голос не подтверждён, итоги перечитываются так часто. */
const RECHECK_MS = 20_000

interface DiscussionSource {
  comments: Ref<GetComment[] | null>
  failed: Ref<boolean>
  loading: Ref<boolean>
  reload: () => Promise<void>
}

export function usePostPollVotes(
  postId: Ref<string>,
  poll: Ref<PostPoll>,
  discussion?: DiscussionSource
) {
  const auth = useAuthStore()
  const store = usePollVotesStore()

  const local = shallowRef<GetComment[] | null>(null)
  const comments = discussion?.comments ?? local
  const loaded = computed(() => comments.value !== null)
  const failed = ref(false)
  const loadFailed = discussion?.failed ?? failed
  const failure = ref('')
  let request = 0
  async function load(): Promise<void> {
    if (discussion) return discussion.reload()
    const id = postId.value
    if (!id) return
    const current = ++request
    try {
      const data = await fetchComments(id, '', `poll-${id}-${Date.now()}`)
      if (current !== request || postId.value !== id) return
      local.value = data
      failed.value = false
    } catch {
      if (current === request) failed.value = true
    }
  }
  const tally = computed(() => tallyVotes(comments.value ?? [], poll.value.options.length))
  if (!discussion)
    watch(tally, (value) => {
      if (loaded.value) store.setVoteComments(postId.value, value.voteComments)
    })

  const address = computed(() => (auth.isUserAuthenticated && auth.getUserAddress) || '')
  const voting = computed(() => store.isSending(address.value, postId.value))
  const confirmedVote = computed<number | null>(() =>
    address.value ? (tally.value.byAddress.get(address.value) ?? null) : null
  )
  const pending = computed(() =>
    address.value ? store.pendingFor(address.value, postId.value) : null
  )

  // Голос дошёл до ноды — локальная отметка больше не нужна.
  watch(
    [confirmedVote, pending],
    ([confirmed, p]) => {
      if (p && confirmed === p.vote) store.removePending(address.value, postId.value)
    },
    { immediate: true }
  )

  /** Свой голос: неподтверждённый важнее — он новее. */
  const myVote = computed<number | null>(() => pending.value?.vote ?? confirmedVote.value)

  /** Итоги с учётом своего неподтверждённого голоса. */
  const counts = computed<number[]>(() => {
    const out = [...tally.value.counts]
    const p = pending.value
    if (p && confirmedVote.value !== p.vote && p.vote < out.length) {
      out[p.vote] = (out[p.vote] ?? 0) + 1
      if (confirmedVote.value !== null)
        out[confirmedVote.value] = (out[confirmedVote.value] ?? 1) - 1
    }
    return out
  })
  const total = computed(() => counts.value.reduce((sum, n) => sum + n, 0))

  const canVote = computed(
    () =>
      !!address.value &&
      !!postId.value &&
      myVote.value === null &&
      !voting.value &&
      loaded.value &&
      !loadFailed.value &&
      !discussion?.loading.value
  )

  async function vote(index: number): Promise<void> {
    if (!auth.isUserAuthenticated) {
      appToast.info({ message: t('poll.signIn') })
      return
    }
    const option = poll.value.options[index]
    if (!canVote.value || option === undefined) return
    const voter = address.value
    const id = postId.value
    store.setSending(voter, id, true)
    failure.value = ''
    try {
      const txid = await sendPollVote(id, index, option)
      store.addPending(voter, id, index, txid)
    } catch (error) {
      if (address.value !== voter || postId.value !== id) return
      failure.value = userErrorText(error, t('poll.failed'))
      if (!discussion)
        appToast.error({
          message: t('poll.failed'),
          description: userErrorText(error, '') || undefined,
        })
    } finally {
      store.setSending(voter, id, false)
    }
  }

  // Пока голос не подтверждён — перечитываем итоги: комментарий-голос
  // появится у ноды через блок-другой.
  let timer: ReturnType<typeof setInterval> | null = null
  watch(
    pending,
    (p) => {
      if (p && !timer) timer = setInterval(() => void load(), RECHECK_MS)
      if (!p && timer) {
        clearInterval(timer)
        timer = null
      }
    },
    { immediate: true }
  )

  if (!discussion) {
    onMounted(() => void load())
    watch(postId, () => {
      local.value = null
      failed.value = false
      void load()
    })
  }
  watch([postId, address], () => {
    failure.value = ''
  })
  onBeforeUnmount(() => {
    request++
    if (timer) clearInterval(timer)
  })

  return {
    counts,
    total,
    myVote,
    pending,
    canVote,
    voting,
    loaded,
    loadFailed,
    vote,
    failure,
    retry: load,
  }
}
