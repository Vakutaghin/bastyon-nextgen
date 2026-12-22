<template>
  <SC_PaidNotice role="note">
    <SC_PaidNoticeText>
      <LoadingOutlined v-if="access === 'checking'" spin />
      <LockOutlined v-else />
      <span>{{ text }}</span>
    </SC_PaidNoticeText>

    <SC_PaidNoticeAction v-if="access === 'buy'" type="button" @click="openModal">
      <CrownOutlined />
      <SC_PaidButtonLabel v-if="perMonth">
        {{ t('paidSubscriptions.post.buyTitle') }}
        <SC_PaidButtonSub>{{ perMonth }}</SC_PaidButtonSub>
      </SC_PaidButtonLabel>
      <template v-else>{{ t('paidSubscriptions.post.buyActionShort') }}</template>
    </SC_PaidNoticeAction>
    <SC_PaidNoticeAction
      v-else-if="access === 'follow'"
      type="button"
      :disabled="relations.isSubscribePending(author)"
      @click="follow"
    >
      {{ t('subscriptions.subscribe') }}
    </SC_PaidNoticeAction>
    <SC_PaidNoticeAction v-else-if="access === 'guest'" type="button" @click="openModal">
      {{ t('paidSubscriptions.post.guestAction') }}
    </SC_PaidNoticeAction>
    <SC_PaidNoticeAction
      v-else-if="access === 'error'"
      type="button"
      class="secondary"
      @click="retry"
    >
      {{ t('paidSubscriptions.retry') }}
    </SC_PaidNoticeAction>
  </SC_PaidNotice>
</template>

<script setup lang="ts">
import { CrownOutlined, LoadingOutlined, LockOutlined } from '@/components/icons'
import {
  SC_PaidNotice,
  SC_PaidNoticeText,
  SC_PaidNoticeAction,
  SC_PaidButtonLabel,
  SC_PaidButtonSub,
} from './styled'

/** Пост «для платных подписчиков», закрытый для смотрящего: что не так и как открыть. */
const props = defineProps<{ author: string }>()

import { usePaidPostNotice } from '@/features/money/subscriptions/use-paid-post-notice'

const { t, relations, access, text, perMonth, follow, retry, openModal } = usePaidPostNotice(props)
</script>
