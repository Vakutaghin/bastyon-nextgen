<script setup lang="ts">
import { shallowRef } from 'vue'
import { Crown, Clock3 } from '@lucide/vue'
import type { DialogOptions } from '@/services/dialog-types'
import { usePriceEditor } from '@/features/money/subscriptions/use-price-editor'
import { PAID_PLANS, SATOSHI, planCost } from '@/helpers/paid-subscription/plans'
import { formatPkoin } from '@/helpers/paid-subscription/format'
import Confirmation from '../../actions/confirmation.vue'
import OrbitField from '../../controls/orbit-field.vue'
import OrbitButton from '../../controls/orbit-button.vue'
import OrbitSkeleton from '../../loader/orbit-skeleton.vue'
import { SC_Panel } from '../wallet.styled'
const question = shallowRef<DialogOptions>()
const {
  t,
  priceFailed,
  reloadPrice,
  store,
  current,
  input,
  saving,
  canSave,
  numeric,
  valid,
  submit,
  confirmDisable,
} = usePriceEditor((q) => (question.value = q))
</script>
<template>
  <SC_Panel class="overview" data-testid="price-editor">
    <h2><Crown :size="20" />{{ t('paidSubscriptions.price.title') }}</h2>
    <small>{{ t('paidSubscriptions.price.lead') }}</small>
    <div v-if="priceFailed" class="row" role="alert">
      {{ t('paidSubscriptions.errReadSettings')
      }}<OrbitButton variant="soft" @click="reloadPrice">{{
        t('paidSubscriptions.retry')
      }}</OrbitButton>
    </div>
    <OrbitSkeleton v-else-if="current === undefined" :rows="2" />
    <template v-else>
      <div class="row" role="status">
        <template v-if="current > 0"
          >{{ t('paidSubscriptions.price.current') }}
          <strong>{{
            t('paidSubscriptions.perMonth', { price: formatPkoin(current * SATOSHI) })
          }}</strong></template
        >
        <span v-else>{{
          t(current < 0 ? 'paidSubscriptions.price.off' : 'paidSubscriptions.price.notSet')
        }}</span>
        <small v-if="store.pricePending"
          ><Clock3 :size="14" /> {{ t('paidSubscriptions.price.pending') }}</small
        >
      </div>
      <OrbitField
        v-model="input"
        type="text"
        inputmode="numeric"
        :disabled="saving"
        :label="t('paidSubscriptions.price.label')"
        :placeholder="t('paidSubscriptions.price.placeholder')"
        :error="input && !valid ? t('paidSubscriptions.price.invalid') : undefined"
        @keydown.enter.prevent="submit"
      />
      <div v-if="valid" class="row">
        <small v-for="plan in PAID_PLANS" :key="plan.id"
          >{{ t('paidSubscriptions.plans.' + plan.id) }}
          <strong>{{ formatPkoin(planCost(numeric, plan)) }} PKOIN</strong></small
        >
      </div>
      <div class="row">
        <OrbitButton :busy="store.priceSaving" :disabled="!canSave" @click="submit">{{
          t(current > 0 ? 'paidSubscriptions.price.save' : 'paidSubscriptions.price.enable')
        }}</OrbitButton>
        <OrbitButton
          variant="ghost"
          v-if="current > 0"
          :disabled="saving"
          @click="confirmDisable"
          >{{ t('paidSubscriptions.price.disable') }}</OrbitButton
        >
      </div>
      <small>{{ t('paidSubscriptions.price.howToPost') }}</small>
    </template>
  </SC_Panel>
  <Confirmation v-if="question" :question="question" @close="question = undefined" />
</template>
