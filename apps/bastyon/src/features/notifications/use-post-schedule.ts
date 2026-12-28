import { computed, ref, watchEffect, type Ref } from 'vue'
import type { PendingPost } from '@/stores/pending-posts-store'

// Один таймер на ближайшую публикацию, даже если оба списка закрыты.
export function usePostSchedule(posts: Ref<PendingPost[]>) {
  const now = ref(Date.now())
  const groups = computed(() => {
    const waiting: PendingPost[] = []
    const scheduled: PendingPost[] = []
    for (const post of posts.value) {
      const at = post.scheduledAt
      if (at && Number.isFinite(at) && at > now.value) scheduled.push(post)
      else waiting.push(post)
    }
    scheduled.sort((a, b) => a.scheduledAt! - b.scheduledAt!)
    return { waiting, scheduled }
  })

  function refreshSchedule() {
    now.value = Date.now()
  }

  watchEffect((cleanup) => {
    const next = groups.value.scheduled[0]?.scheduledAt
    if (!next) return
    // Даты дальше 24 дней не помещаются в один setTimeout.
    const timer = setTimeout(refreshSchedule, Math.min(next - Date.now(), 2_147_483_647))
    cleanup(() => clearTimeout(timer))
  })

  return { groups, refreshSchedule }
}
