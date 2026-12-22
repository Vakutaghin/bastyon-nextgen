<template>
  <!-- Оформить или продлить. Без цены автора кнопки нет, на своём профиле тоже:
       подписаться на себя нельзя, а цена и подписчики — на странице «Платные подписки». -->
  <SC_PaidProfileButton
    v-if="!isOwn && price !== undefined && price > 0"
    type="button"
    :class="{ active: activeUntil !== null }"
    :aria-haspopup="'dialog'"
    @click="openModal"
  >
    <CrownOutlined />
    <!-- Сумма или срок — второй строкой: в одну строку подпись не помещалась. -->
    <SC_PaidButtonLabel>
      {{ t('paidSubscriptions.profile.own') }}
      <SC_PaidButtonSub>{{ subLabel }}</SC_PaidButtonSub>
    </SC_PaidButtonLabel>
  </SC_PaidProfileButton>
</template>

<script setup lang="ts">
import { CrownOutlined } from '@/components/icons'
import { SC_PaidButtonLabel, SC_PaidButtonSub, SC_PaidProfileButton } from './styled'

const props = defineProps<{
  address: string
  /** Настройки аккаунта, если страница профиля их уже загрузила (accSet). */
  settings?: Record<string, unknown> | null
}>()

import { usePaidProfileButton } from '@/features/money/subscriptions/use-paid-profile-button'

const { t, price, isOwn, activeUntil, subLabel, openModal } = usePaidProfileButton(props)
</script>
