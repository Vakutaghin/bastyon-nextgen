<template>
  <Modal
    :open="store.modal.open"
    :width="460"
    :centered="true"
    :closable="!paying"
    :mask-closable="!paying"
    @cancel="close"
  >
    <template #title
      >{{ t('paidSubscriptions.modal.title') }} <HelpLink topic="paid-subscriptions"
    /></template>
    <SC_ModalBody>
      <SC_PaidBody>
        <SC_PaidAuthor>
          <Avatar
            :src="avatar ?? undefined"
            alt=""
            :fallback-text="name"
            :size="40"
            shape="circle"
          />
          <SC_PaidAuthorText>
            <SC_PaidAuthorName>{{ name }}</SC_PaidAuthorName>
            <SC_PaidAuthorPrice v-if="price && price > 0">
              {{ t('paidSubscriptions.perMonth', { price: formatPkoin(price * SATOSHI) }) }}
            </SC_PaidAuthorPrice>
          </SC_PaidAuthorText>
        </SC_PaidAuthor>

        <SC_PaidCenter v-if="!status && !failed">
          <Spin />
          <span>{{ t('paidSubscriptions.modal.loading') }}</span>
        </SC_PaidCenter>

        <SC_PaidCenter v-else-if="!status">
          <span>{{ t('paidSubscriptions.modal.error') }}</span>
          <Button size="small" @click="reload">{{ t('paidSubscriptions.retry') }}</Button>
        </SC_PaidCenter>

        <SC_PaidText v-else-if="status.kind === 'unavailable'">
          {{ t('paidSubscriptions.modal.unavailable') }}
        </SC_PaidText>

        <SC_PaidText v-else-if="status.kind === 'open'">
          {{ t('paidSubscriptions.modal.open') }}
        </SC_PaidText>

        <template v-else>
          <SC_PaidStatus v-if="status.kind === 'active'" class="active" role="status">
            <CheckCircleOutlined />
            {{ t('paidSubscriptions.modal.activeUntil', { date: formatTermDate(status.until) }) }}
          </SC_PaidStatus>
          <SC_PaidStatus v-else-if="status.endedAt" role="status">
            {{ t('paidSubscriptions.modal.endedAt', { date: formatTermDate(status.endedAt) }) }}
          </SC_PaidStatus>

          <SC_PaidText v-if="status.kind === 'inactive'">
            {{ t('paidSubscriptions.modal.lead') }}
          </SC_PaidText>

          <SC_PaidText v-if="!purchaseSupported">
            {{ t('paidSubscriptions.modal.unsupported') }}
          </SC_PaidText>

          <SC_PaidText v-else-if="!status.offers.length">
            {{ t('paidSubscriptions.modal.nothingToPay') }}
          </SC_PaidText>

          <template v-else>
            <SC_PlanList role="radiogroup" :aria-label="t('paidSubscriptions.modal.choose')">
              <SC_PlanOption
                v-for="offer in status.offers"
                :key="offer.plan"
                type="button"
                role="radio"
                :aria-checked="offer.plan === selectedPlan"
                :class="{ selected: offer.plan === selectedPlan }"
                :disabled="paying"
                @click="selectedPlan = offer.plan"
              >
                <SC_PlanRadio aria-hidden="true" />
                <SC_PlanText>
                  <span>
                    <SC_PlanName>{{ t(`paidSubscriptions.plans.${offer.plan}`) }}</SC_PlanName>
                    <SC_PlanSaving v-if="!offer.topUp && SAVINGS[offer.plan]">
                      {{ t('paidSubscriptions.modal.saving', { percent: SAVINGS[offer.plan] }) }}
                    </SC_PlanSaving>
                  </span>
                  <SC_PlanUntil>
                    {{ t('paidSubscriptions.modal.until', { date: formatTermDate(offer.until) }) }}
                  </SC_PlanUntil>
                </SC_PlanText>
                <SC_PlanAmount>
                  {{ formatPkoin(offer.amount) }} PKOIN
                  <SC_PlanAmountNote v-if="offer.topUp">
                    {{ t('paidSubscriptions.modal.topUp', { cost: formatPkoin(offer.cost) }) }}
                  </SC_PlanAmountNote>
                </SC_PlanAmount>
              </SC_PlanOption>
            </SC_PlanList>

            <SC_PaidText v-if="!following">{{
              t('paidSubscriptions.modal.willSubscribe')
            }}</SC_PaidText>

            <SC_PaidError v-if="insufficient">
              {{ t('paidSubscriptions.modal.insufficient') }}
            </SC_PaidError>
            <SC_PaidNote v-else-if="balance !== null">
              {{ t('paidSubscriptions.modal.balance', { amount: formatPkoin(balance) }) }}
            </SC_PaidNote>

            <SC_PaidNote>{{ t('paidSubscriptions.modal.howItWorks') }}</SC_PaidNote>

            <!-- Перевод не отменить: без галочки кнопка оплаты не нажимается. -->
            <SC_PaidConfirm v-if="selectedOffer">
              <Checkbox v-model:checked="confirmed" :disabled="paying">
                {{
                  t('paidSubscriptions.modal.confirm', {
                    amount: formatPkoin(selectedOffer.amount),
                    name,
                  })
                }}
              </Checkbox>
            </SC_PaidConfirm>
          </template>
        </template>
      </SC_PaidBody>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <Button :disabled="paying" @click="close">{{ t('paidSubscriptions.close') }}</Button>
        <Button
          v-if="selectedOffer"
          type="primary"
          :loading="paying"
          :disabled="insufficient || !confirmed"
          @click="onPay"
        >
          {{ t('paidSubscriptions.modal.pay', { amount: formatPkoin(selectedOffer.amount) }) }}
        </Button>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import Checkbox from '@/components/checkbox'
import Spin from '@/components/spin'
import Button from '@/components/button'
import Avatar from '@/components/avatar/avatar.vue'
import { CheckCircleOutlined } from '@/components/icons'
import Modal, { SC_ModalActions, SC_ModalBody } from '@/components/modal'
import { SATOSHI } from '@/helpers/paid-subscription/plans'
import { formatPkoin, formatTermDate } from '@/helpers/paid-subscription/format'
import {
  SC_PaidBody,
  SC_PaidAuthor,
  SC_PaidAuthorText,
  SC_PaidAuthorName,
  SC_PaidAuthorPrice,
  SC_PaidStatus,
  SC_PaidText,
  SC_PaidNote,
  SC_PaidError,
  SC_PaidCenter,
  SC_PlanList,
  SC_PlanOption,
  SC_PlanRadio,
  SC_PlanText,
  SC_PlanName,
  SC_PlanSaving,
  SC_PlanUntil,
  SC_PlanAmount,
  SC_PlanAmountNote,
  SC_PaidConfirm,
} from './styled'
import HelpLink from '@/b-components/help/help-link.vue'

import { usePaidSubscriptionModal } from '@/features/money/subscriptions/use-paid-subscription-modal'

const {
  t,
  store,
  name,
  avatar,
  price,
  status,
  following,
  purchaseSupported,
  failed,
  paying,
  selectedPlan,
  selectedOffer,
  confirmed,
  balance,
  insufficient,
  reload,
  close,
  onPay,
  SAVINGS,
} = usePaidSubscriptionModal()
</script>
