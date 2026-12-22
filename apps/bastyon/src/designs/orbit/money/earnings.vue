<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { Coins, ChevronRight, CircleHelp } from '@lucide/vue'
import { useWalletEarnings } from '@/features/money/use-wallet-earnings'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Panel } from './wallet.styled'
const { t, earnings, cards, error, isLoading, refetch } = useWalletEarnings()
</script>
<template>
  <SC_Panel>
    <div class="heading">
      <h2><Coins :size="20" />{{ t('wallet.earningsTitle') }}</h2>
      <TopicLink class="chip" topic="earnings" :aria-label="t('sidebarData.tabs.help')"
        ><CircleHelp :size="18"
      /></TopicLink>
    </div>
    <OrbitSkeleton v-if="isLoading" :rows="3" />
    <div v-else-if="error || !earnings" role="status" class="row">
      {{ t(error ? 'wallet.earningsError' : 'wallet.earningsEmpty') }}
      <OrbitButton variant="soft" @click="refetch()">{{
        t('messenger.history.retry')
      }}</OrbitButton>
    </div>
    <template v-else>
      <div class="heading item" v-for="card in cards" :key="card.key">
        <span>{{ card.label }}</span
        ><strong>{{ card.value }} PKOIN</strong>
      </div>
    </template>
    <RouterLink to="/monetization" class="venue" data-testid="earnings-monetization">
      <span
        ><b>{{ t('wallet.monetizationBannerTitle') }}</b
        ><small>{{ t('wallet.monetizationBannerText') }}</small></span
      ><ChevronRight :size="18" />
    </RouterLink>
  </SC_Panel>
</template>
