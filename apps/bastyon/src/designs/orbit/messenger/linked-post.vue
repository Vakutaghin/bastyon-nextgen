<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { BastyonLinkTarget } from '@/helpers/common/bastyon-link'
import { useLinkedPost } from '@/features/messenger/room/use-linked-post'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
const props = defineProps<{ target: BastyonLinkTarget }>()
const { t } = useI18n()
const { imageBlocked } = useTorMedia()
const { post, isLoading, isDeleted, restriction, snippet, thumbnailUrl, formattedDate } =
  useLinkedPost(props)
</script>
<template>
  <span v-if="isLoading">{{ t('chat.postLoading') }}</span>
  <span v-else-if="isDeleted">{{ t('postCard.repostDeleted') }}</span>
  <template v-else-if="post">
    <small>{{ post.author.name }} - {{ formattedDate }}</small>
    <span v-if="restriction">{{ t('postCard.visibility.' + restriction) }}</span>
    <template v-else>
      <img
        v-if="!imageBlocked && thumbnailUrl && safeHttpImageUrl(thumbnailUrl)"
        :src="thumbnailUrl"
        referrerpolicy="no-referrer"
        alt=""
        loading="lazy"
      />
      <strong>{{ post.title || t('chat.postInBastyon') }}</strong
      ><span>{{ snippet }}</span>
    </template>
  </template>
  <span v-else>{{ t('chat.postInBastyon') }}</span>
</template>
