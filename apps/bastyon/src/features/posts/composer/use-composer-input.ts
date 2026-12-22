import { useTemplateRef, ref, watch, nextTick, onMounted } from 'vue'
import { useComposerMentions } from './use-composer-mentions'
import type { PostComposer } from './use-post-composer'

export function useComposerInput(composer: PostComposer) {
  const { message, onMessageInput, submitting, addTextTags, articleMode } = composer
  // ── Эмодзи-пикер для тела поста ─────────────────────────────────────
  const textareaRef = useTemplateRef<HTMLTextAreaElement | { $el?: HTMLTextAreaElement }>(
    'textareaRef'
  )
  const emojiOpen = ref(false)

  function getTextareaEl(): HTMLTextAreaElement | null {
    const r = textareaRef.value
    if (!r) return null
    if (typeof (r as HTMLTextAreaElement).focus === 'function') return r as HTMLTextAreaElement
    return (r as { $el?: HTMLTextAreaElement }).$el ?? null
  }

  function insertEmoji(emoji: string): void {
    emojiOpen.value = false
    const current = message.value || ''
    const el = getTextareaEl()
    if (!el) {
      onMessageInput(current + emoji)
      return
    }
    const start = el.selectionStart ?? current.length
    const end = el.selectionEnd ?? current.length
    onMessageInput(current.slice(0, start) + emoji + current.slice(end))
    void nextTick(() => {
      el.focus()
      const pos = start + emoji.length
      try {
        el.setSelectionRange(pos, pos)
      } catch {
        /* noop */
      }
    })
  }

  // ── @-меншены в теле поста ──────────────────────────────────────────
  const {
    show: mentionShow,
    results: mentionResults,
    searching: mentionSearching,
    highlight: mentionHighlight,
    update: updateMentions,
    close: closeMentions,
    select: selectMention,
    onKeydown: onMentionKeydown,
  } = useComposerMentions({
    getText: () => message.value || '',
    getEl: getTextareaEl,
    setText: onMessageInput,
  })

  function onComposerInput(e: Event): void {
    const el = e.target as HTMLTextAreaElement
    onMessageInput(el.value, el.selectionStart)
    updateMentions()
  }

  // Пока идёт публикация, форма заблокирована целиком (поля — через :disabled):
  // картинки уже грузятся по списку на момент нажатия, правка на полпути попала
  // бы в пост лишь частично, а после публикации форма всё равно очищается.
  // Пикер эмодзи и подсказки @-имён вставляют текст мимо поля — их закрываем.
  watch(submitting, (busy) => {
    if (!busy) return
    emojiOpen.value = false
    closeMentions()
  })

  // Ушли из текста — хэштег, который набирали последним, тоже тег. Подсказки
  // закрываются чуть позже: клик по строке (mousedown.prevent) успевает отработать.
  function onComposerBlur(): void {
    addTextTags()
    window.setTimeout(closeMentions, 120)
  }
  // Поле текста растёт по мере набора, как в ленте: без своей прокрутки.
  function autosize(): void {
    const el = getTextareaEl()
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
  watch(message, () => void nextTick(autosize))
  watch(articleMode, (article) => {
    if (!article) void nextTick(autosize)
  })
  onMounted(autosize)

  return {
    emojiOpen,
    getTextareaEl,
    insertEmoji,
    mentionShow,
    mentionResults,
    mentionSearching,
    mentionHighlight,
    updateMentions,
    selectMention,
    onMentionKeydown,
    onComposerInput,
    onComposerBlur,
  }
}
