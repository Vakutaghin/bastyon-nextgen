<template>
  <SC_LimitsWork>
    <SC_LimitsPage>
      <SC_LimitsTitle>{{ t('limits.title') }}</SC_LimitsTitle>

      <SC_LimitsLoading v-if="showLoading"> {{ t('limits.loading') }} </SC_LimitsLoading>

      <SC_LimitsError v-else-if="failure" role="status">
        {{ failure }}
        <SC_LimitCtaButton type="button" :disabled="isFetching" @click="refresh">{{
          t('messenger.history.retry')
        }}</SC_LimitCtaButton>
      </SC_LimitsError>

      <template v-if="hasAnyData">
        <SC_LimitsList>
          <SC_LimitRow v-if="reputationValue != null">
            <SC_LimitLabel>{{ t('limits.reputation') }}</SC_LimitLabel>
            <SC_LimitValue>{{ reputationValue }}</SC_LimitValue>
          </SC_LimitRow>
          <SC_LimitRow v-if="statusValue != null">
            <SC_LimitLabel>{{ t('limits.status') }}</SC_LimitLabel>
            <SC_LimitValue>{{ statusValue }}</SC_LimitValue>
          </SC_LimitRow>
          <SC_LimitRow v-for="row in limitRows" :key="row.key">
            <SC_LimitLabel>{{ row.label }}</SC_LimitLabel>
            <span v-if="row.unspent !== null">
              <SC_LimitValue>{{ row.unspent }}</SC_LimitValue>
              <SC_LimitValueMuted> / {{ row.total ?? '-' }}</SC_LimitValueMuted>
            </span>
            <SC_LimitValueMuted v-else>{{ t('common.noData') }}</SC_LimitValueMuted>
          </SC_LimitRow>
        </SC_LimitsList>

        <SC_LimitCtaNotice v-if="showCta">
          <SC_LimitCtaHeading>{{ t('limits.ctaHeading') }}</SC_LimitCtaHeading>
          <SC_LimitCtaText>{{ t('limits.upgradeOptions') }}</SC_LimitCtaText>
          <SC_LimitCtaActions>
            <SC_LimitCtaButton type="button" @click="goToBuy">
              {{ t('limits.ctaBuy') }}
            </SC_LimitCtaButton>
          </SC_LimitCtaActions>
        </SC_LimitCtaNotice>
      </template>

      <SC_LimitsLoading v-else-if="!showLoading && !failure">
        {{ t('limits.noData') }}
        <SC_LimitCtaButton type="button" :disabled="isFetching" @click="refresh">{{
          t('messenger.history.retry')
        }}</SC_LimitCtaButton>
      </SC_LimitsLoading>
    </SC_LimitsPage>
  </SC_LimitsWork>
</template>

<script setup lang="ts">
import { useAccountLimits } from '@/features/money/use-account-limits'
import {
  SC_LimitsWork,
  SC_LimitsPage,
  SC_LimitsTitle,
  SC_LimitsList,
  SC_LimitRow,
  SC_LimitLabel,
  SC_LimitValue,
  SC_LimitValueMuted,
  SC_LimitCtaNotice,
  SC_LimitCtaHeading,
  SC_LimitCtaText,
  SC_LimitCtaActions,
  SC_LimitCtaButton,
  SC_LimitsLoading,
  SC_LimitsError,
} from './limits-page.styled'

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
} = useAccountLimits()
</script>
