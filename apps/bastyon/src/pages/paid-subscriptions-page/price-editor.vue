<template>
  <SC_PaidCard>
    <SC_PaidSectionTitle>{{ t('paidSubscriptions.price.title') }}</SC_PaidSectionTitle>
    <SC_PaidLead>{{ t('paidSubscriptions.price.lead') }}</SC_PaidLead>

    <SC_PriceState v-if="priceFailed && current === undefined">
      {{ t('paidSubscriptions.errReadSettings') }}
      <Button @click="reloadPrice">{{ t('paidSubscriptions.retry') }}</Button>
    </SC_PriceState>
    <SC_PriceState v-else-if="current === undefined" class="pending">
      <LoadingOutlined spin />
      {{ t('paidSubscriptions.price.loading') }}
    </SC_PriceState>
    <template v-else>
      <SC_PriceState :class="{ pending: !!store.pricePending }">
        <ClockCircleOutlined v-if="store.pricePending" />
        <span v-if="current > 0">
          {{ t('paidSubscriptions.price.current') }}
          <strong>{{
            t('paidSubscriptions.perMonth', { price: formatPkoin(current * SATOSHI) })
          }}</strong>
        </span>
        <span v-else-if="current < 0">{{ t('paidSubscriptions.price.off') }}</span>
        <span v-else>{{ t('paidSubscriptions.price.notSet') }}</span>
        <span v-if="store.pricePending">· {{ t('paidSubscriptions.price.pending') }}</span>
      </SC_PriceState>

      <SC_PriceRow>
        <SC_PriceField>
          {{ t('paidSubscriptions.price.label') }}
          <SC_PriceInput
            v-model="input"
            type="number"
            inputmode="numeric"
            :min="MIN_PRICE"
            :max="MAX_PRICE"
            step="1"
            :placeholder="t('paidSubscriptions.price.placeholder')"
            :disabled="saving"
            @keydown.enter="submit"
          />
        </SC_PriceField>
        <SC_PriceActions>
          <Button type="primary" :loading="store.priceSaving" :disabled="!canSave" @click="submit">
            {{
              current > 0 ? t('paidSubscriptions.price.save') : t('paidSubscriptions.price.enable')
            }}
          </Button>
          <Button v-if="current > 0" danger :disabled="saving" @click="confirmDisable">
            {{ t('paidSubscriptions.price.disable') }}
          </Button>
        </SC_PriceActions>
      </SC_PriceRow>

      <SC_FieldError v-if="input && !valid">{{
        t('paidSubscriptions.price.invalid')
      }}</SC_FieldError>
      <SC_PriceTerms v-else-if="valid">
        <span v-for="plan in PAID_PLANS" :key="plan.id">
          {{ t(`paidSubscriptions.plans.${plan.id}`) }}:
          <strong>{{ formatPkoin(planCost(numeric, plan)) }} PKOIN</strong>
        </span>
      </SC_PriceTerms>

      <SC_PaidLead>{{ t('paidSubscriptions.price.howToPost') }}</SC_PaidLead>
    </template>
  </SC_PaidCard>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Button from '@/components/button'
import { ClockCircleOutlined, LoadingOutlined } from '@/components/icons'
import {
  MAX_PRICE,
  MIN_PRICE,
  PAID_PLANS,
  SATOSHI,
  planCost,
} from '@/helpers/paid-subscription/plans'
import { formatPkoin } from '@/helpers/paid-subscription/format'
import {
  SC_PaidCard,
  SC_PaidSectionTitle,
  SC_PaidLead,
  SC_PriceState,
  SC_PriceRow,
  SC_PriceField,
  SC_PriceInput,
  SC_PriceActions,
  SC_PriceTerms,
  SC_FieldError,
} from './paid-subscriptions-page.styled'

import { usePriceEditor } from '@/features/money/subscriptions/use-price-editor'

const {
  priceFailed,
  reloadPrice,
  t,
  current,
  store,
  input,
  saving,
  canSave,
  numeric,
  valid,
  submit,
  confirmDisable,
} = usePriceEditor((question) => Modal.confirm(question))
</script>
