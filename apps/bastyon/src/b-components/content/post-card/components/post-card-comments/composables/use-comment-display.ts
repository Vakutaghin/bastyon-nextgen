import { ref, onBeforeUnmount } from 'vue'
import type { GetComment } from '@/types/rpc-responses/get-comments'
import { useCommentsStore } from '@/stores'
import { formatTimeCompact } from '@/helpers/common/date-formatter'
import {
  formatCommentMessageHtml as formatCommentMessageHtmlRaw,
  formatCommentDateAndTime,
  getCommentImages,
  compressedNumber,
} from '@/features/posts/comments/helpers'
export function useCommentDisplay() {
  // --- Тик для реактивного обновления относительного времени (раз в минуту). ---
  const nowTick = ref(0)
  const relativeTimer = window.setInterval(() => {
    nowTick.value++
  }, 60_000)

  // --- Display helpers (передаются детям через контекст дерева комментариев). ---
  function formatCommentDate(time: number): string {
    void nowTick.value
    return formatTimeCompact(time)
  }
  function formatCommentDateFull(time: number): string {
    return formatCommentDateAndTime(time)
  }
  function getCommentImagesList(comment: GetComment): string[] {
    return getCommentImages(comment)
  }

  function formatScore(n: number | undefined | null): string {
    if (n === undefined || n === null || !Number.isFinite(n) || n === 0) return '0'
    return compressedNumber(n) || String(n)
  }

  function formatCommentMessageHtml(comment: GetComment): string {
    const overridden = useCommentsStore().editedMessages[comment.id]
    if (typeof overridden === 'string') {
      const patched = {
        ...comment,
        msg: JSON.stringify({ message: overridden, url: '', images: [], info: '' }),
      } as GetComment
      return formatCommentMessageHtmlRaw(patched)
    }
    return formatCommentMessageHtmlRaw(comment)
  }
  function isCommentEdited(comment: GetComment): boolean {
    if (typeof useCommentsStore().editedMessages[comment.id] === 'string') return true
    return !!comment.edit || comment.timeUpd > comment.time
  }

  // --- Cleanup. ---
  onBeforeUnmount(() => {
    clearInterval(relativeTimer)
  })

  return {
    formatScore,
    formatCommentDate,
    formatCommentDateFull,
    formatCommentMessageHtml,
    isCommentEdited,
    getCommentImagesList,
  }
}
