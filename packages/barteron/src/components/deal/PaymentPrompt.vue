<script setup lang="ts">
import type { BarteronHost } from '../../contracts'
import { useMarketI18n } from '../../i18n'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
defineProps<{ quote: NonNullable<NonNullable<BarteronHost['dealWallet']>['quote']> }>()
const emit = defineEmits<{ answer: [approved: boolean] }>()
const { t, locale } = useMarketI18n()
function amount(units: number) {
  return (
    (units / 1e8).toLocaleString(locale.value, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 8,
    }) + ' PKOIN'
  )
}
</script>
<template>
  <UiDialog :open="true" :title="t('deal.transfer.approve')" @close="emit('answer', false)">
    <dl data-testid="payment-quote">
      <dt>{{ t('deal.transfer.from') }}</dt>
      <dd>{{ quote.owner }}</dd>
      <dt>{{ t('deal.transfer.recipient') }}</dt>
      <dd>{{ quote.to }}</dd>
      <dt>{{ t('deal.title') }}</dt>
      <dd>{{ quote.message }}</dd>
      <dt>{{ t('deal.transfer.net') }}</dt>
      <dd>{{ amount(quote.received) }}</dd>
      <dt>{{ t('deal.transfer.fee') }}</dt>
      <dd>{{ amount(quote.fee) }}</dd>
      <dt>{{ t('deal.transfer.total') }}</dt>
      <dd>
        <strong>{{ amount(quote.total) }}</strong>
      </dd>
    </dl>
    <template #actions>
      <UiButton variant="neutral" data-testid="payment-cancel" @click="emit('answer', false)">{{
        t('ui.cancel')
      }}</UiButton>
      <UiButton data-testid="payment-confirm" @click="emit('answer', true)">{{
        t('deal.transfer.confirm')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
<style scoped>
dl {
  margin: 0;
  font-variant-numeric: tabular-nums;
}
dt {
  color: var(--text2);
  font-size: 13px;
}
dd {
  overflow-wrap: anywhere;
  margin: 2px 0 12px;
}
strong {
  color: var(--pkoin);
}
</style>
