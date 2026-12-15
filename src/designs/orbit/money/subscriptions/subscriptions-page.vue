<script setup lang="ts">
import TopicLink from '../../help/topic-link.vue'
import { CircleHelp, Crown, Users } from '@lucide/vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import OrbitShell from '../../layout/orbit-shell.vue'
import GlobalSearch from '../../search/global-search.vue'
import FeedFilters from '../../feed/feed-filters.vue'
import { useFeedPage } from '../../feed/use-feed-page'
import { SC_Stream } from '../../feed/styled'
import { useWalletPage } from '../use-wallet-page'
import { SC_Tabs } from '../wallet.styled'
import SubscriberList from './subscriber-list.vue'
import SubscriptionList from './subscription-list.vue'
import PriceEditor from './price-editor.vue'
const { t } = useI18n()
const { state, command, dialog } = useFeedPage(true)
const { owner } = useWalletPage()
const route = useRoute()
const subscribers = computed(() => route.query.tab === 'subscribers')
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions
      ><TopicLink topic="paid-subscriptions" :aria-label="t('sidebarData.tabs.help')"
        ><CircleHelp :size="21" /></TopicLink
    ></template>
    <SC_Stream v-if="owner" :key="owner">
      <SC_Tabs :aria-label="t('paidSubscriptions.title')" data-testid="subscription-tabs">
        <RouterLink
          v-for="tab in ['subscriptions', 'subscribers']"
          :key="tab"
          replace
          :to="{ query: { ...route.query, tab } }"
          custom
          v-slot="{ href, navigate }"
        >
          <a
            :href="href"
            :aria-current="subscribers === (tab === 'subscribers') ? 'page' : undefined"
            @click="navigate"
            ><component :is="tab === 'subscribers' ? Users : Crown" :size="17" />{{
              t('paidSubscriptions.tabs.' + tab)
            }}</a
          >
        </RouterLink>
      </SC_Tabs>
      <template v-if="subscribers"><PriceEditor /><SubscriberList /></template>
      <SubscriptionList v-else />
    </SC_Stream>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
