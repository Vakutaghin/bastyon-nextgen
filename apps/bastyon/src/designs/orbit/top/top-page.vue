<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Check, Info, LockOpen, Search, UserPlus, X } from '@lucide/vue'
import { useHistoryNav } from '@/composables/use-history-nav'
import { formatTopReputation } from '@/helpers/common/top-format'
import { TOP_SIZE } from '@/services/top-accounts'
import OrbitShell from '../layout/orbit-shell.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import AccountSummary from '../controls/account-summary.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import Confirmation from '../actions/confirmation.vue'
import FeedAside from '../feed/feed-aside.vue'
import FeedFilters from '../feed/feed-filters.vue'
import GlobalSearch from '../search/global-search.vue'
import { useFeedPage } from '../feed/use-feed-page'
import { SC_Stream, SC_Notice } from '../feed/styled'
import { SC_Create } from '../layout/panels.styled'
import { useTopPage } from './use-top-page'
import { SC_Intro, SC_Ranking } from './styled'

const showInfo = ref(false)
const { t } = useI18n()
const { canBack, go } = useHistoryNav()
const { state, dialog, command } = useFeedPage(true)
const {
  store,
  relations,
  myAddress,
  query,
  filtering,
  found,
  shown,
  namesLoading,
  namesPending,
  namesFailed,
  retryNames,
  setSentinel,
  canFollow,
  followBusy,
  followLabel,
  profilePath,
  nameOf,
  markOf,
  avatarOf,
  metaOf,
  toggleFollow,
  confirmUnblock,
  question,
} = useTopPage()
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #right="{ close }">
      <FeedAside @dismiss="close" @tags="dialog = 'tags'" @filter="command('feed')" />
    </template>
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions>
      <SC_Create>
        <OrbitButton
          variant="soft"
          :aria-label="t(canBack ? 'header.back' : 'sidebarData.tabs.feed')"
          @click="canBack ? go('back') : command('feed')"
        >
          <ArrowLeft :size="17" /><span>{{
            t(canBack ? 'header.back' : 'sidebarData.tabs.feed')
          }}</span>
        </OrbitButton>
      </SC_Create>
    </template>
    <SC_Stream>
      <SC_Intro>
        <div class="tools-row">
          <OrbitField
            v-model="query"
            :label="t('topAccounts.filter')"
            hide-label
            :placeholder="t('relations.search')"
            autocomplete="off"
            @keydown.esc="query = ''"
          >
            <template #prefix><Search :size="18" /></template>
            <template #suffix>
              <OrbitButton
                v-if="query"
                variant="ghost"
                :icon-label="t('a11y.clear')"
                @click="query = ''"
                ><X :size="18"
              /></OrbitButton>
            </template>
          </OrbitField>
          <OrbitButton
            variant="ghost"
            :icon-label="t('profile.info')"
            :title="t('profile.info')"
            :aria-expanded="showInfo"
            aria-controls="top-info"
            @click="showInfo = !showInfo"
            ><Info :size="20"
          /></OrbitButton>
        </div>
        <p id="top-info" v-show="showInfo">{{ t('topAccounts.note', { n: TOP_SIZE }) }}</p>
        <p v-if="namesPending" role="status">{{ t('topAccounts.filterLoadingNames') }}</p>
        <p v-else-if="filtering && store.status === 'ready' && !namesFailed" role="status">
          {{
            found.length
              ? t('relations.searchFound', { n: found.length }, found.length)
              : t('topAccounts.filterEmpty')
          }}
        </p>
      </SC_Intro>
      <SC_Notice v-if="store.status === 'error'" role="alert">
        {{ t('topAccounts.failed') }}
        <OrbitButton @click="store.load(true)">{{ t('topAccounts.retry') }}</OrbitButton>
      </SC_Notice>
      <SC_Notice v-else-if="store.status !== 'ready'" role="status">
        {{ t('topAccounts.loading') }}<OrbitSkeleton :rows="8" />
      </SC_Notice>
      <template v-else>
        <SC_Notice v-if="namesFailed" role="alert">
          {{ t('profile.loadFailed') }}
          <OrbitButton @click="retryNames">{{ t('topAccounts.retry') }}</OrbitButton>
        </SC_Notice>
        <SC_Ranking v-if="shown.length" role="list" data-testid="top-accounts">
          <li
            v-for="{ entry: { address, reputation }, rank } in shown"
            :key="address"
            :data-me="address === myAddress || undefined"
          >
            <router-link :to="profilePath(address)">
              <b class="rank" :data-place="rank">{{ rank }}</b>
              <OrbitSkeleton v-if="namesLoading && !store.profiles[address]" :rows="1" />
              <AccountSummary
                v-else
                :title="nameOf(address)"
                :image="avatarOf(address)"
                :mark="markOf(address)"
                :detail="metaOf(address)"
              >
                <template v-if="address === myAddress" #badge
                  ><span class="you">{{ t('topAccounts.you') }}</span></template
                >
              </AccountSummary>
              <span class="metric"
                >{{ formatTopReputation(reputation)
                }}<small>{{ t('topAccounts.reputation') }}</small></span
              >
            </router-link>
            <template v-if="canFollow(address)">
              <OrbitButton
                v-if="relations.isBlocked(address)"
                variant="soft"
                :busy="relations.isPending(address)"
                :icon-label="t('comments.unblock')"
                :title="t('comments.unblock')"
                @click="confirmUnblock(address)"
              >
                <LockOpen v-if="!relations.isPending(address)" :size="18" /><span>{{
                  t('comments.unblock')
                }}</span>
              </OrbitButton>
              <OrbitButton
                v-else
                data-testid="top-follow"
                :variant="relations.isSubscribed(address) ? 'soft' : 'primary'"
                :icon-label="followLabel(address)"
                :title="followLabel(address)"
                :busy="followBusy(address)"
                @click="toggleFollow(address)"
              >
                <template v-if="!followBusy(address)">
                  <Check v-if="relations.isSubscribed(address)" :size="18" />
                  <UserPlus v-else :size="18" />
                </template>
                <span>{{ followLabel(address) }}</span>
              </OrbitButton>
            </template>
          </li>
        </SC_Ranking>
        <div
          v-if="shown.length < found.length"
          :ref="setSentinel"
          class="sentinel"
          aria-hidden="true"
        />
      </template>
    </SC_Stream>
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
