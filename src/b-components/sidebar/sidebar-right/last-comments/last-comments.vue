<template>
  <SC_LastCommentsRoot>
    <SC_LastCommentsCaption>{{ t('sidebar.lastComments') }}</SC_LastCommentsCaption>
    <SC_LastCommentsLoading v-if="isLoading">
      <Spin size="small">
        <template #indicator>
          <LoadingOutlined class="loading-icon" spin />
        </template>
      </Spin>
    </SC_LastCommentsLoading>
    <SC_LastCommentsEmpty v-else-if="!displayComments.length">
      {{ t('sidebar.noComments') }}
    </SC_LastCommentsEmpty>
    <SC_LastCommentsList v-else>
      <SC_LastCommentItem v-for="item in displayComments" :key="item.id" @click="openPost(item)">
        <SC_LastCommentIcons>
          <SC_LastCommentAvatar>
            <img
              v-if="item.authorAvatar"
              :src="item.authorAvatar"
              :alt="item.authorName"
              loading="lazy"
              decoding="async"
            />
            <SC_LastCommentLetter v-else>
              {{ item.authorName.charAt(0).toUpperCase() }}
            </SC_LastCommentLetter>
          </SC_LastCommentAvatar>
          <SC_LastCommentArrow class="fas fa-long-arrow-alt-right" />
          <SC_LastCommentAvatar>
            <img
              v-if="item.toAvatar"
              :src="item.toAvatar"
              :alt="item.toName"
              loading="lazy"
              decoding="async"
            />
            <SC_LastCommentLetter v-else>
              {{ item.toName ? item.toName.charAt(0).toUpperCase() : '?' }}
            </SC_LastCommentLetter>
          </SC_LastCommentAvatar>
        </SC_LastCommentIcons>
        <SC_LastCommentContent>
          <SC_LastCommentNames>{{ item.authorName }}</SC_LastCommentNames>
          <span> → </span>
          <SC_LastCommentNames>{{ item.toName || '—' }}</SC_LastCommentNames>
          : <SC_LastCommentMessage>{{ item.message }}</SC_LastCommentMessage>
        </SC_LastCommentContent>
      </SC_LastCommentItem>
    </SC_LastCommentsList>
  </SC_LastCommentsRoot>
</template>

<script setup lang="ts">
// «Последние комментарии» справа: свежие комментарии сети, раз в минуту
// обновляются (use-comments-queries), имена — из общего кэша подписей
// (user-names), чтобы обновление списка не сбрасывало ники на адреса.
import { useRecentComments, type DisplayComment } from '@/features/feed/use-recent-comments'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { LoadingOutlined } from '@/components/icons'
import Spin from '@/components/spin/spin.vue'
import { useModalStore } from '@/stores/modal-store'
import { usePostsStore } from '@/stores/posts-store'
import {
  SC_LastCommentsRoot,
  SC_LastCommentsCaption,
  SC_LastCommentsList,
  SC_LastCommentItem,
  SC_LastCommentIcons,
  SC_LastCommentAvatar,
  SC_LastCommentLetter,
  SC_LastCommentArrow,
  SC_LastCommentContent,
  SC_LastCommentNames,
  SC_LastCommentMessage,
  SC_LastCommentsLoading,
  SC_LastCommentsEmpty,
} from './styled'

const { t } = useI18n()
const router = useRouter()
const modalStore = useModalStore()
const postsStore = usePostsStore()

const { displayComments, isLoading } = useRecentComments()

function openPost(item: DisplayComment): void {
  const post = postsStore.getPostByShareId(item.postid)
  if (post) {
    modalStore.openPostModal(post as Parameters<typeof modalStore.openPostModal>[0])
    return
  }
  // Поста нет среди загруженных (почти всегда у свежих комментариев) —
  // страница поста с переходом к этому комментарию, как в старом клиенте.
  void router.push({
    name: 'post',
    params: { txid: item.postid },
    query: item.parentid ? { commentid: item.id, parentid: item.parentid } : { commentid: item.id },
  })
}
</script>
