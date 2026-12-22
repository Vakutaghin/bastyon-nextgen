import { useRestrictionForPost } from '@/features/posts/use-post-restriction'
import { usePostsStore } from '@/stores/posts-store'
import type { AdaptedPost } from '@/types/adapted-post'
export function usePlayablePosts() {
  const store = usePostsStore()
  const restriction = useRestrictionForPost()
  return (posts: AdaptedPost[]) =>
    posts.filter(
      (p) =>
        !p.repostDeleted &&
        !p.pending &&
        !p.txFailed &&
        !store.isPostDeleted(p.txid) &&
        !store.isPostDeleted(p.hash) &&
        !store.isPostDeleted(p.id) &&
        !restriction(p)
    )
}
