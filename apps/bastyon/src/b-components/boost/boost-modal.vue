<template>
  <Modal
    :open="boostStore.isOpen"
    :width="440"
    :centered="true"
    :closable="!sending"
    :mask-closable="!sending"
    :title="t('boost.title')"
    @cancel="handleCancel"
  >
    <SC_ModalBody>
      <SC_BoostBody>
        <SC_PostPreview v-if="preview">«{{ preview }}»</SC_PostPreview>

        <SC_Intro>
          {{ t('boost.intro') }}
          <HelpLink topic="boost" :label="t('boost.howItWorks')" />
        </SC_Intro>

        <SC_CurrentBoost v-if="currentBoost > 0">
          {{ t('boost.current', { amount: formatPkoinAmount(currentBoost) }) }}
        </SC_CurrentBoost>

        <SC_PresetRow>
          <SC_PresetBtn
            v-for="preset in PRESETS"
            :key="preset"
            type="button"
            :class="{ active: numericAmount === preset }"
            :disabled="sending"
            @click="amount = String(preset)"
          >
            {{ preset }}
          </SC_PresetBtn>
        </SC_PresetRow>

        <SC_AmountInput
          v-model="amount"
          type="number"
          step="0.01"
          :min="BOOST_MIN_PKOIN"
          inputmode="decimal"
          :aria-label="t('boost.amountPlaceholder', { min: minLabel })"
          :placeholder="t('boost.amountPlaceholder', { min: minLabel })"
          :disabled="sending"
        />

        <SC_BalanceHint v-if="balance !== null">
          {{ t('boost.available', { amount: formatPkoinAmount(balance, 4) }) }}
        </SC_BalanceHint>

        <SC_FieldError v-if="validationError">
          {{ validationError }}
          <HelpLink v-if="insufficient" topic="how-to-buy-pkoin" :label="t('boost.howToBuy')" />
        </SC_FieldError>

        <SC_Forecast aria-live="polite">
          <template v-if="forecast !== null">
            <span>
              {{
                t('boost.probability', {
                  top: BOOST_TOP_POSTS,
                  language: languageName,
                  percent: formatPercent(forecast),
                })
              }}
            </span>
            <SC_ForecastAction
              v-if="fullAmount && forecast < 1"
              type="button"
              :disabled="sending"
              @click="amount = String(fullAmount)"
            >
              {{ t('boost.forFull', { amount: formatPkoinAmount(fullAmount) }) }}
            </SC_ForecastAction>
          </template>
          <span v-else-if="standingsLoading">{{ t('boost.probabilityLoading') }}</span>
          <span v-else>{{ t('boost.probabilityUnknown') }}</span>
        </SC_Forecast>
      </SC_BoostBody>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <Button type="default" :disabled="sending" @click="handleCancel">
          {{ t('boost.cancel') }}
        </Button>
        <Button type="primary" :loading="sending" :disabled="!canSend" @click="onSend">
          {{ t('boost.send') }}
        </Button>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { PRESETS, useBoost } from '@/features/posts/use-boost'
import { formatPkoinAmount } from '@/helpers/common/pkoin-formatter'
import { BOOST_MIN_PKOIN, BOOST_TOP_POSTS } from '@/helpers/content/boost'
import Button from '@/components/button'
import HelpLink from '@/b-components/help/help-link.vue'
import { useEffectsStore } from '@/stores/effects-store'
import Modal, { SC_ModalBody, SC_ModalActions } from '@/components/modal'
// Поля суммы — общие с окном чаевых: оба окна про деньги и выглядят одинаково.
import {
  SC_PresetRow,
  SC_PresetBtn,
  SC_AmountInput,
  SC_BalanceHint,
  SC_FieldError,
} from '@/b-components/donate/styled'
import { playSound } from '@/services/app-sounds'
import {
  SC_BoostBody,
  SC_PostPreview,
  SC_Intro,
  SC_CurrentBoost,
  SC_Forecast,
  SC_ForecastAction,
} from './styled'

const { t } = useI18n()
const effectsStore = useEffectsStore()
const {
  boostStore,
  amount,
  sending,
  balance,
  standingsLoading,
  preview,
  languageName,
  minLabel,
  numericAmount,
  insufficient,
  validationError,
  canSend,
  currentBoost,
  forecast,
  fullAmount,
  formatPercent,
  handleCancel,
  onSend,
} = useBoost(() => {
  playSound('coin')
  if (typeof window !== 'undefined')
    effectsStore.triggerCoins(window.innerWidth / 2, window.innerHeight / 3)
})
</script>
