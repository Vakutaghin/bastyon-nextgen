<script setup lang="ts">
import { inject } from 'vue'
import { fullClientKey } from '../layout/use-shell'
import { RefreshCw, Activity, Award, BadgeCheck, TriangleAlert } from '@lucide/vue'
import { useAccountLimits } from '@/features/money/use-account-limits'
import OrbitShell from '../layout/orbit-shell.vue'
import OrbitButton from '../controls/orbit-button.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Limits } from './limits.styled'

const { state, command, dialog } = useFeedPage(true)
const {
  t,
  limitRows,
  reputationValue,
  statusValue,
  hasAnyData,
  showLoading,
  failure,
  showCta,
  isFetching,
  refresh,
  goToBuy,
} = useAccountLimits(!inject(fullClientKey, false))
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions>
      <OrbitButton
        variant="soft"
        :icon-label="t('postCard.refresh')"
        :title="t('postCard.refresh')"
        :busy="isFetching"
        @click="refresh"
        ><RefreshCw v-if="!isFetching" :size="18"
      /></OrbitButton>
    </template>
    <SC_Stream>
      <div v-if="showLoading" role="status" :aria-label="t('limits.loading')">
        <OrbitSkeleton :rows="5" />
      </div>
      <SC_Notice v-else-if="failure || !hasAnyData" role="status">
        {{ failure || t('limits.noData') }}
        <OrbitButton variant="soft" :disabled="isFetching" @click="refresh">{{
          t('messenger.history.retry')
        }}</OrbitButton>
      </SC_Notice>
      <SC_Limits v-if="hasAnyData" data-testid="account-limits" :aria-busy="isFetching">
        <div class="stats" v-if="reputationValue !== null || statusValue">
          <div v-if="reputationValue !== null">
            <Award :size="20" /><small>{{ t('limits.reputation') }}</small
            ><strong>{{ reputationValue }}</strong>
          </div>
          <div v-if="statusValue">
            <BadgeCheck :size="20" /><small>{{ t('limits.status') }}</small
            ><strong>{{ statusValue }}</strong>
          </div>
        </div>
        <section>
          <h2><Activity :size="19" />{{ t('limits.remaining') }}</h2>
          <ul>
            <li
              v-for="row in limitRows"
              :key="row.key"
              :data-limit="row.key"
              :data-reached="row.reached"
            >
              <span>{{ row.label }}</span>
              <span v-if="row.unspent !== null" class="value"
                ><strong>{{ row.unspent }}</strong> / {{ row.total ?? '-' }}</span
              >
              <small v-else>{{ t('common.noData') }}</small>
              <progress
                v-if="row.total && row.unspent !== null"
                :aria-label="row.label"
                :value="row.unspent"
                :max="row.total"
              />
            </li>
          </ul>
        </section>
        <section v-if="showCta" data-testid="limit-cta">
          <h2><TriangleAlert :size="20" />{{ t('limits.ctaHeading') }}</h2>
          <p>{{ t('limits.upgradeOptions') }}</p>
          <OrbitButton @click="goToBuy">{{ t('limits.ctaBuy') }}</OrbitButton>
        </section>
      </SC_Limits>
    </SC_Stream>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
