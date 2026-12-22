<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeftRight,
  QrCode,
  ChartNoAxesCombined,
  Users,
  TriangleAlert,
  ExternalLink,
  ChevronRight,
  Compass,
} from '@lucide/vue'
import { useWalletBuy } from '@/features/money/use-wallet-buy'
import { PKOIN_EXCHANGES, COINGECKO_MARKETS_URL } from '@/features/money/pkoin-venues'
import { EXCHANGE_TAG } from '@/features/posts/validate-post'
import { openExternal } from '@/helpers/common/open-external'
import { useAuthStore } from '@/blockchain'
import OrbitField from '../controls/orbit-field.vue'
import { SC_Panel } from './wallet.styled'
import ReceiveAddress from './receive-address.vue'
import RateChart from './rate-chart.vue'
const { t } = useI18n()
const auth = useAuthStore()
const {
  exchangeAppRoute,
  commerceRoute,
  tabRoute,
  price,
  pkoinInput,
  usdInput,
  onPkoinInput,
  onUsdInput,
} = useWalletBuy()
</script>
<template>
  <RateChart @price="price = $event" />
  <SC_Panel v-if="price" data-testid="buy-calc">
    <h2><ArrowLeftRight :size="19" />{{ t('walletBuy.calcTitle') }}</h2>
    <div class="split">
      <OrbitField
        v-model="pkoinInput"
        data-testid="buy-calc-pkoin"
        :label="t('walletBuy.calcPkoin')"
        inputmode="decimal"
        @input="onPkoinInput"
        ><template #suffix>PKOIN</template></OrbitField
      >
      <OrbitField
        v-model="usdInput"
        data-testid="buy-calc-usd"
        :label="t('walletBuy.calcUsd')"
        inputmode="decimal"
        @input="onUsdInput"
        ><template #suffix>USD</template></OrbitField
      >
    </div>
    <small>{{ t('walletBuy.calcNote') }}</small>
  </SC_Panel>
  <SC_Panel>
    <h2><QrCode :size="19" />{{ t('walletBuy.addressTitle') }}</h2>
    <ReceiveAddress />
    <small>{{ t('walletBuy.addressHint') }}</small>
  </SC_Panel>
  <SC_Panel data-testid="buy-exchanges">
    <h2><ChartNoAxesCombined :size="19" />{{ t('walletBuy.exchangesTitle') }}</h2>
    <p>{{ t('walletBuy.exchangesText') }}</p>
    <div class="split">
      <a
        class="venue"
        v-for="ex in PKOIN_EXCHANGES"
        :key="ex.id"
        :href="ex.url"
        target="_blank"
        rel="noopener noreferrer"
        data-testid="buy-exchange"
        @click.prevent="openExternal(ex.url)"
      >
        <span
          ><b>{{ ex.name }}</b
          ><small>{{ ex.pair }}</small></span
        ><ExternalLink :size="18" />
      </a>
    </div>
    <small>{{ t('walletBuy.exchangesThin') }}</small>
    <a
      :href="COINGECKO_MARKETS_URL"
      target="_blank"
      rel="noopener noreferrer"
      @click.prevent="openExternal(COINGECKO_MARKETS_URL)"
      >{{ t('walletBuy.exchangesListNote') }} <ExternalLink :size="15"
    /></a>
  </SC_Panel>
  <SC_Panel data-testid="buy-p2p">
    <h2><Users :size="19" />{{ t('walletBuy.p2pTitle') }}</h2>
    <RouterLink :to="exchangeAppRoute" class="venue" data-testid="buy-p2p-exchange">
      <span
        ><b>PKOIN Exchange</b><small>{{ t('walletBuy.p2pExchangeText') }}</small></span
      ><ChevronRight :size="18" />
    </RouterLink>
    <RouterLink :to="commerceRoute" class="venue" data-testid="buy-p2p-commerce">
      <span
        ><b>#{{ EXCHANGE_TAG }}</b
        ><small>{{ t('walletBuy.p2pCommerceText') }}</small></span
      ><ChevronRight :size="18" />
    </RouterLink>
    <div class="risk" role="note" data-testid="buy-risk">
      <TriangleAlert :size="19" /><span
        ><b>{{ t('walletBuy.riskTitle') }}</b> {{ t('walletBuy.riskText') }}</span
      >
    </div>
  </SC_Panel>
  <SC_Panel data-testid="buy-tools">
    <h2><Compass :size="19" />{{ t('walletBuy.toolsTitle') }}</h2>
    <div class="row">
      <RouterLink class="chip" :to="tabRoute('transfers')">{{
        t('walletBuy.toolSend')
      }}</RouterLink>
      <RouterLink class="chip" :to="tabRoute('history')">{{
        t('walletBuy.toolHistory')
      }}</RouterLink>
      <RouterLink
        class="chip"
        v-if="auth.getUserAddress"
        :to="'/explorer/address/' + encodeURIComponent(auth.getUserAddress)"
        >{{ t('walletBuy.toolExplorer') }}</RouterLink
      >
      <RouterLink class="chip" :to="tabRoute('earnings')">{{
        t('walletBuy.toolEarnings')
      }}</RouterLink>
      <RouterLink class="chip" :to="{ name: 'limits' }">{{ t('walletBuy.toolLimits') }}</RouterLink>
      <TopicLink class="chip" topic="how-to-buy-pkoin">{{ t('walletBuy.toolHelp') }}</TopicLink>
    </div>
  </SC_Panel>
</template>
