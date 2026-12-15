import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { voteCommentBody } from '@/helpers/content/poll'
import { usePollVotesStore } from '@/stores/poll-votes-store'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import { usePostPollVotes } from './use-post-poll-votes'

const mocks = vi.hoisted(() => ({ send: vi.fn(), fetch: vi.fn() }))
const address = ref('A')
vi.mock('@/blockchain', () => ({
  useAuthStore: () => ({
    get getUserAddress() {
      return address.value
    },
    isUserAuthenticated: true,
  }),
}))
vi.mock('@/features/posts/comments/comment-sender', () => ({ sendPollVote: mocks.send }))
vi.mock('@/features/posts/comments/helpers/fetch-comments', () => ({ fetchComments: mocks.fetch }))
vi.mock('@/i18n', () => ({ t: (key: string) => key }))

const poll = ref({ title: 'Выбрать цвет', options: ['Синий', 'Голубой'] })
function render() {
  const comments = ref<GetComment[] | null>([])
  const failed = ref(false)
  const loading = ref(false)
  const reload = vi.fn().mockResolvedValue(undefined)
  const id = ref('post')
  const wrapper = mount(
    defineComponent({
      setup: () => usePostPollVotes(id, poll, { comments, failed, loading, reload }),
      template: '<div />',
    })
  )
  return { wrapper, vm: wrapper.vm, comments, id, failed, loading }
}
describe('Опрос с общим обсуждением', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    address.value = 'A'
    vi.clearAllMocks()
  })
  it('две карточки не отправляют один голос дважды, поздний ответ относится к исходному аккаунту и посту', async () => {
    const one = render(),
      two = render()
    let finish!: (id: string) => void
    mocks.send.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve
        })
    )
    const vote = one.vm.vote(1)
    await two.vm.vote(0)
    expect(mocks.send).toHaveBeenCalledTimes(1)
    address.value = 'B'
    one.id.value = 'other'
    finish('tx')
    await vote
    const store = usePollVotesStore()
    expect(store.pendingFor('A', 'post')?.vote).toBe(1)
    expect(store.pendingFor('B', 'other')).toBeNull()
    expect(store.isSending('A', 'post')).toBe(false)
    expect(two.vm.myVote).toBeNull()
    one.wrapper.unmount()
    two.wrapper.unmount()
  })
  it('без загруженных данных и после ошибки нет повторного голосования. Подтверждение снимает ожидание', async () => {
    const { wrapper, vm, comments, failed, loading } = render()
    comments.value = null
    await vm.vote(1)
    comments.value = []
    failed.value = true
    await vm.vote(1)
    failed.value = false
    loading.value = true
    await vm.vote(1)
    expect(mocks.send).not.toHaveBeenCalled()
    loading.value = false
    mocks.send.mockResolvedValueOnce('tx')
    await vm.vote(1)
    expect(vm.myVote).toBe(1)
    expect(vm.pending).toBeTruthy()
    expect(vm.counts).toEqual([0, 1])
    comments.value = [
      { address: 'A', time: 12, msg: JSON.stringify(voteCommentBody(1, 'Голубой')) } as GetComment,
    ]
    await flushPromises()
    expect(vm.pending).toBeNull()
    expect(vm.counts).toEqual([0, 1])
    expect(vm.canVote).toBe(false)
    expect(mocks.fetch).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})
