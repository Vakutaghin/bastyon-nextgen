import { computed } from 'vue'
import type { SharePostData } from '@/blockchain/core/actions/post-action'
import type { ComposerForm } from './use-composer-form'
import type { ComposerSource } from '../composer-source'
import { audiosSetting } from '@/helpers/content/post-audios'
import { encodeArticleContent } from '@/helpers/content/article-codec'
import { parsePoll } from '@/helpers/content/poll'

export function usePostPayload(form: ComposerForm, source?: ComposerSource | null) {
  const {
    isEdit,
    cleanedPoll,
    audios,
    effectiveVisibility,
    scheduledTime,
    articleMode,
    caption,
    articleContent,
    articleCover,
    postTags,
    language,
    editId,
    message,
    postUrl,
    pendingPointer,
    base64List,
    repostId,
  } = form
  // Опрос уходит в настройки (`s.poll`): поле `p`, которое заполнял старый
  // клиент, нода не хранит. При правке — опрос опубликованного поста как есть:
  // голоса привязаны к номерам вариантов, менять их после публикации нельзя.
  const published = isEdit ? parsePoll(source?.settings?.poll) : null
  const publishedPoll = published ? { title: published.title, list: published.options } : null
  const withPoll = (settings: SharePostData['settings']): SharePostData['settings'] => {
    const poll = publishedPoll ?? (cleanedPoll.value?.list.length ? cleanedPoll.value : null)
    return poll ? { ...settings, poll } : settings
  }

  /** Список записей — в настройки, когда их больше одной. */
  const withAudios = (settings: SharePostData['settings']): SharePostData['settings'] => {
    const list = audiosSetting(audios.uploaded.value)
    return list ? { ...settings, audios: list } : settings
  }

  /** Базовые настройки: видимость + (опц.) отложенное время. */
  const baseSettings = computed(() => {
    const s: NonNullable<SharePostData['settings']> = { f: effectiveVisibility.value }
    if (scheduledTime.value > 1) s.t = scheduledTime.value
    return s
  })

  /**
   * Текущий пост в форме SharePostData.
   * На этапе валидации/превью images содержат base64; перед отправкой они
   * заменяются на загруженные URL (см. publish).
   */
  return computed<SharePostData>(() => {
    if (articleMode.value) {
      // Статья: тело — Editor.js {blocks} с закодированным текстом (как у старого
      // клиента), заголовок — caption; settings.v='a', version=2.
      return {
        caption: caption.value.trim(),
        // При правке не теряем дополнительные вложения нестандартной статьи.
        images: [
          ...(articleCover.value ? [articleCover.value] : []),
          ...(isEdit ? (source?.images?.slice(1) ?? []) : []),
        ],
        articleContent: encodeArticleContent(articleContent.value ?? { blocks: [] }),
        tags: postTags.value,
        language: language.value,
        settings: { ...baseSettings.value, v: 'a', version: 2 },
        txidEdit: editId.value || undefined,
      }
    }
    return {
      message: message.value.trim(),
      caption: caption.value.trim(),
      // Пока видео грузится, проверяем пост как видео: заголовок обязателен.
      url: postUrl.value || pendingPointer.value,
      tags: postTags.value,
      images: base64List.value,
      poll: cleanedPoll.value,
      language: language.value,
      settings: withAudios(withPoll(baseSettings.value)),
      txidEdit: editId.value || undefined,
      txidRepost: repostId.value || undefined,
    }
  })
}
