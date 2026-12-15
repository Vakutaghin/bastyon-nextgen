<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import { useFeedPage } from '../feed/use-feed-page'
import { SC_Stream } from '../feed/styled'
import { SC_Tabs } from './wallet.styled'
import { useWalletPage, walletTabs } from './use-wallet-page'
import Balances from './balances.vue'
import WalletHistory from './wallet-history.vue'
import Earnings from './earnings.vue'
import WalletTransfer from './wallet-transfer.vue'
import WalletBuy from './wallet-buy.vue'
const { t } = useI18n()
const { state, command, dialog } = useFeedPage(true)
const { owner, active, tabLink } = useWalletPage()
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <SC_Stream v-if="owner" :key="owner">
      <SC_Tabs :aria-label="t('wallet.title')" data-testid="wallet-tabs">
        <RouterLink
          v-for="tab in walletTabs"
          :key="tab.id"
          :to="tabLink(tab.id)"
          custom
          v-slot="{ href, navigate }"
        >
          <a :href="href" :aria-current="active === tab.id ? 'page' : undefined" @click="navigate"
            ><component :is="tab.icon" :size="17" />{{ t('wallet.' + tab.label) }}</a
          >
        </RouterLink>
      </SC_Tabs>
      <Balances v-if="active === 'balances'" />
      <WalletTransfer v-else-if="active === 'transfers'" />
      <WalletHistory v-else-if="active === 'history'" />
      <Earnings v-else-if="active === 'earnings'" />
      <WalletBuy v-else-if="active === 'buy'" />
    </SC_Stream>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
