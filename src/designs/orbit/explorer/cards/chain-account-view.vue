<script setup lang="ts">
import { formatTopReputation } from '@/helpers/common/top-format'
import { RouterLink } from 'vue-router'
import AccountSummary from '../../controls/account-summary.vue'
import { SC_Info } from './styled'
import HashValue from '../hash-value.vue'
import ExplorerError from '../chain-error.vue'
import { formatExplorerNumber, formatExplorerPkoin } from '@/features/explorer/format-explorer'
import { labelForTxType } from '@/features/explorer/tx-type-labels'
import { formatDateTimeExact, formatTimeAgo } from '@/helpers/common/date-formatter'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import { userAvatar } from '@/services/user-names'
import OrbitSkeleton from '../../loader/orbit-skeleton.vue'
import { useChainAccount } from '@/features/explorer/cards/use-chain-account'
defineOptions({ name: 'ChainAccountView' })

const p = defineProps<{ address: string }>()

const {
  t,
  EM_DASH,
  isLoading,
  error,
  errorMessage,
  address,
  account,
  txLoading,
  earnings,
  recent,
  profile,
  isDeleted,
  displayName,
  badges,
  registeredAt,
  keyCount,
  flags,
  bans,
  hasEarnings,
  openTx,
} = useChainAccount(p)
</script>

<template>
  <OrbitSkeleton :rows="5" v-if="isLoading && !account" />
  <ExplorerError v-else-if="error || !account" :message="errorMessage" />
  <SC_Info v-else>
    <div class="ChainHead">
      <AccountSummary :image="userAvatar(address, profile?.i) ?? undefined" :title="displayName" />
      <div class="ChainHeadText">
        <div class="ChainHeadName">
          <span class="ChainBadge" v-for="badge in badges" :key="badge">
            {{ t(`profile.badges.${badge}`) }}
          </span>
          <span class="ChainBadge" v-if="account.state?.trial">
            {{ t('chainInfo.trial') }}
          </span>
          <span class="ChainBadge" v-if="isDeleted">
            {{ t('chainInfo.accountDeleted') }}
          </span>
        </div>
        <div class="ChainHeadSub">
          <HashValue :value="address" full />
        </div>
      </div>
    </div>

    <div class="TxMetaGrid">
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.balance') }}</small>
        <div class="TxMetaValue">
          <template v-if="account.balance !== null">
            {{ formatExplorerPkoin(account.balance) }} PKOIN
          </template>
          <small class="ChainMuted" v-else>{{ EM_DASH }}</small>
        </div>
      </div>

      <template v-if="profile">
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.reputation') }}</small>
          <div class="TxMetaValue">{{ formatTopReputation(profile.reputation) }}</div>
        </div>

        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.registered') }}</small>
          <div class="TxMetaValue">
            <div>
              {{ formatDateTimeExact(registeredAt) }}
              <small class="ChainMuted" v-if="account.state?.user_reg_height">
                · #{{ formatExplorerNumber(account.state.user_reg_height) }}
              </small>
            </div>
            <HashValue v-if="account.registration" :value="account.registration.txid" kind="tx" />
          </div>
        </div>
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.profileUpdated') }}</small>
          <div class="TxMetaValue">
            <div v-if="profile.update">{{ formatDateTimeExact(profile.update) }}</div>
            <HashValue v-if="profile.hash" :value="profile.hash" kind="tx" />
          </div>
        </div>

        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.posts') }}</small>
          <div class="TxMetaValue">
            {{ formatExplorerNumber(profile.postcnt ?? 0) }}
            <small class="ChainMuted" v-if="profile.dltdcnt">
              · {{ t('chainInfo.postsDeleted', { n: profile.dltdcnt }) }}
            </small>
          </div>
        </div>
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.followers') }}</small>
          <div class="TxMetaValue">
            {{ formatExplorerNumber(profile.subscribers_count ?? 0) }} /
            {{ formatExplorerNumber(profile.subscribes_count ?? 0) }}
          </div>
        </div>

        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.likers') }}</small>
          <div class="TxMetaValue">{{ formatExplorerNumber(profile.likers_count ?? 0) }}</div>
        </div>
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.blockings') }}</small>
          <div class="TxMetaValue">
            {{ formatExplorerNumber(profile.blockings_count ?? 0) }} /
            {{ formatExplorerNumber(profile.blockers_count ?? 0) }}
          </div>
        </div>

        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.actions') }}</small>
          <div class="TxMetaValue">{{ formatExplorerNumber(profile.actions ?? 0) }}</div>
        </div>
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.chatKeys') }}</small>
          <div class="TxMetaValue">
            <template v-if="keyCount">{{
              t('chainInfo.chatKeysPublished', { n: keyCount })
            }}</template>
            <small class="ChainMuted" v-else>{{ t('chainInfo.chatKeysMissing') }}</small>
          </div>
        </div>

        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.moderation') }}</small>
          <div class="TxMetaValue">
            <template v-if="flags || bans">
              <div v-if="flags">{{ t('chainInfo.flags', { n: flags }) }}</div>
              <div v-if="bans">{{ t('chainInfo.bans', { n: bans }) }}</div>
            </template>
            <small class="ChainMuted" v-else>{{ t('chainInfo.moderationClean') }}</small>
          </div>
        </div>
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('chainInfo.language') }}</small>
          <div class="TxMetaValue">{{ profile.l ? profile.l.toUpperCase() : EM_DASH }}</div>
        </div>
      </template>
    </div>

    <section class="ChainSection" v-if="hasEarnings">
      <h3 class="ChainSectionTitle">{{ t('chainInfo.earnings') }}</h3>
      <div class="TxMetaGrid">
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('wallet.earningsLottery') }}</small>
          <div class="TxMetaValue">{{ formatExplorerPkoin(earnings!.lottery) }} PKOIN</div>
        </div>
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('wallet.earningsDonation') }}</small>
          <div class="TxMetaValue">{{ formatExplorerPkoin(earnings!.donation) }} PKOIN</div>
        </div>
        <div class="TxMetaCell">
          <small class="TxMetaLabel">{{ t('wallet.earningsTransfer') }}</small>
          <div class="TxMetaValue">{{ formatExplorerPkoin(earnings!.transfer) }} PKOIN</div>
        </div>
      </div>
    </section>

    <section class="ChainSection">
      <h3 class="ChainSectionTitle">{{ t('chainInfo.recentTx') }}</h3>
      <small class="ChainMuted" v-if="txLoading && !recent.length">{{
        t('explorerPage.loading')
      }}</small>
      <small class="ChainMuted" v-else-if="!recent.length">{{
        t('explorerPage.addressTxEmpty')
      }}</small>
      <div class="ChainList" v-else>
        <button
          class="ChainRow"
          v-for="row in recent"
          :key="row.tx.txid"
          type="button"
          @click="openTx(row.tx.txid)"
        >
          <b class="ChainRowLabel">{{ labelForTxType(row.tx.type) }}</b>
          <code class="ChainRowHash">{{ row.tx.txid }}</code>
          <small class="ChainRowMeta" :class="row.move.direction">
            <template v-if="row.move.direction !== 'change'">
              {{ row.move.direction === 'in' ? '+' : '−'
              }}{{ formatPkoinAmount(row.move.amount, 4) }}
            </template>
          </small>
          <small class="ChainRowMeta" :title="formatDateTimeExact(row.tx.nTime)">
            {{ formatTimeAgo(row.tx.nTime) }}
          </small>
        </button>
      </div>
    </section>

    <RouterLink v-if="profile && !isDeleted" v-slot="{ href, navigate }" custom :to="`/${address}`">
      <a class="ChainFooterLink" :href="href" @click="navigate">
        {{ t('explorerShared.openProfile') }}
      </a>
    </RouterLink>
  </SC_Info>
</template>
