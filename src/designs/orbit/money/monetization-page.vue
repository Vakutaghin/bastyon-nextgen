<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import {
  BadgeCheck,
  CalendarDays,
  ChartNoAxesCombined,
  CircleHelp,
  Copy,
  Mail,
  Megaphone,
  MessagesSquare,
  Repeat2,
  Wallet,
  Zap,
} from '@lucide/vue'
import { useAuthStore } from '@/blockchain'
import { SUPPORT_EMAIL, useMonetization } from '@/features/money/use-monetization'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import { useFeedPage } from '../feed/use-feed-page'
import { SC_Stream } from '../feed/styled'
import OrbitButton from '../controls/orbit-button.vue'
import WalletHistory from './wallet-history.vue'
import { SC_Panel } from './wallet.styled'
const { state, command, dialog } = useFeedPage(true)
const auth = useAuthStore()
const { t, copyEmail, writeToTeam } = useMonetization()
const steps = [
  ['monetization.flowAdvertiserTitle', 'monetization.flowAdvertiserText', Megaphone],
  ['monetization.flowBoostTitle', 'monetization.flowBoostText', Zap],
  ['monetization.flowReadersTitle', 'monetization.flowReadersText', MessagesSquare],
  ['monetization.flowPayoutTitle', 'monetization.flowPayoutText', Wallet],
] as const
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <SC_Stream data-testid="monetization">
      <SC_Panel class="overview">
        <p>{{ t('monetization.lead') }}</p>
        <div class="row">
          <TopicLink topic="monetization" class="chip"
            ><CircleHelp :size="17" />{{ t('monetization.moreInHelp') }}</TopicLink
          >
          <RouterLink v-if="auth.isUserAuthenticated" to="/wallets?tab=history" class="chip">{{
            t('monetization.whenLink')
          }}</RouterLink>
        </div>
      </SC_Panel>
      <WalletHistory
        v-if="auth.isUserAuthenticated && auth.getUserAddress"
        :key="auth.getUserAddress"
        payouts-only
      />
      <SC_Panel>
        <h2><Repeat2 :size="20" />{{ t('monetization.flowTitle') }}</h2>
        <div class="split">
          <div class="item" v-for="([title, text, icon], index) in steps" :key="title">
            <strong class="row"
              ><component :is="icon" :size="18" />{{ index + 1 }}. {{ t(title) }}</strong
            >
            <small>{{ t(text) }}</small>
          </div>
        </div>
        <p>{{ t('monetization.flowLoop') }}</p>
      </SC_Panel>
      <SC_Panel>
        <h2><BadgeCheck :size="19" />{{ t('monetization.whoTitle') }}</h2>
        <p>{{ t('monetization.whoText') }}</p>
        <small>{{ t('monetization.whoAction') }}</small>
        <div class="row">
          <OrbitButton variant="soft" @click="writeToTeam"
            ><Mail :size="17" />{{ SUPPORT_EMAIL }}</OrbitButton
          >
          <OrbitButton variant="ghost" :icon-label="t('monetization.copyEmail')" @click="copyEmail"
            ><Copy :size="17"
          /></OrbitButton>
        </div>
        <div class="item">
          <h2><CalendarDays :size="19" />{{ t('monetization.whenTitle') }}</h2>
          <p>{{ t('monetization.whenText') }}</p>
        </div>
        <div class="item">
          <h2><Wallet :size="19" />{{ t('monetization.withdrawTitle') }}</h2>
          <p>{{ t('monetization.withdrawText') }}</p>
          <RouterLink v-if="auth.isUserAuthenticated" to="/wallets?tab=buy">{{
            t('monetization.withdrawLink')
          }}</RouterLink>
          <TopicLink v-else topic="how-to-buy-pkoin">{{
            t('monetization.withdrawLink')
          }}</TopicLink>
        </div>
        <div class="item">
          <h2><ChartNoAxesCombined :size="19" />{{ t('monetization.growTitle') }}</h2>
          <p v-for="tip in ['growMore', 'growPeople', 'growVideo']" :key="tip">
            {{ t('monetization.' + tip) }}
          </p>
        </div>
      </SC_Panel>
    </SC_Stream>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
