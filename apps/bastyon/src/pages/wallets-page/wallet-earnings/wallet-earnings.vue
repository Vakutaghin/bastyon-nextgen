<template>
  <SC_Earnings>
    <SC_EarningsTitle
      >{{ t('wallet.earningsTitle') }} <HelpLink topic="earnings"
    /></SC_EarningsTitle>

    <SC_EarningsState v-if="isLoading">{{ t('wallet.earningsLoading') }}</SC_EarningsState>

    <SC_EarningsState v-else-if="error">
      {{ t('wallet.earningsError') }}
    </SC_EarningsState>

    <SC_EarningsCards v-else-if="earnings">
      <SC_EarningsCard v-for="card in cards" :key="card.key">
        <SC_EarningsLabel>{{ card.label }}</SC_EarningsLabel>
        <span>
          <SC_EarningsValue>{{ card.value }}</SC_EarningsValue>
          <SC_EarningsUnit>PKOIN</SC_EarningsUnit>
        </span>
      </SC_EarningsCard>
    </SC_EarningsCards>

    <SC_EarningsState v-else>{{ t('wallet.earningsEmpty') }}</SC_EarningsState>

    <!-- Выплаты монетизации приходят переводами — они в «Получено переводами и чаевыми». -->
    <SC_MonetizationBanner :to="{ name: 'monetization' }" data-testid="earnings-monetization">
      <SC_MonetizationIcon aria-hidden="true"><DollarOutlined /></SC_MonetizationIcon>
      <SC_MonetizationBody>
        <SC_MonetizationTitle>{{ t('wallet.monetizationBannerTitle') }}</SC_MonetizationTitle>
        <SC_MonetizationText>{{ t('wallet.monetizationBannerText') }}</SC_MonetizationText>
      </SC_MonetizationBody>
      <SC_MonetizationChevron aria-hidden="true"><RightOutlined /></SC_MonetizationChevron>
    </SC_MonetizationBanner>
  </SC_Earnings>
</template>

<script setup lang="ts">
import { useWalletEarnings } from '@/features/money/use-wallet-earnings'
import {
  SC_Earnings,
  SC_EarningsTitle,
  SC_EarningsCards,
  SC_EarningsCard,
  SC_EarningsLabel,
  SC_EarningsValue,
  SC_EarningsUnit,
  SC_EarningsState,
  SC_MonetizationBanner,
  SC_MonetizationBody,
  SC_MonetizationChevron,
  SC_MonetizationIcon,
  SC_MonetizationText,
  SC_MonetizationTitle,
} from './wallet-earnings.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { DollarOutlined, RightOutlined } from '@/components/icons'

const { t, earnings, isLoading, error, cards } = useWalletEarnings()
</script>
