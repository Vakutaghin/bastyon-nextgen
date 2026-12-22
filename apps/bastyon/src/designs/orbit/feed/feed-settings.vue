<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { LOCALE_NAMES, SUPPORTED_LOCALES, type Locale } from '@/i18n'
import { useUIStore } from '@/stores/ui-store'
import { useFiltersStore } from '@/stores/filters-store'
import { MIN_REPUTATION_RANGE, REPUTATION_PRESETS } from '@/stores/filters-store-consts'
import { formatTopReputation } from '@/helpers/common/top-format'
import OrbitSwitch from '../controls/orbit-switch.vue'
import { SC_Settings, SC_Chips } from './styled'
const { t } = useI18n()
const ui = useUIStore()
const filters = useFiltersStore()
function toggle(lang: Locale) {
  const list = ui.contentLanguages
  ui.setFeedLanguages(list.includes(lang) ? list.filter((item) => item !== lang) : [...list, lang])
}
function setMin(event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.validity.badInput)
    filters.setMinReputation(input.value === '' ? null : input.valueAsNumber)
  input.value = String(filters.minReputation ?? '')
}
</script>
<template>
  <SC_Settings>
    <OrbitSwitch
      :label="t('sidebar.topFirst')"
      :model-value="filters.topFirst"
      @update:model-value="filters.toggleTopFirst()"
    />
    <SC_Chips v-if="filters.topFirst">
      <button
        v-for="item in filters.timeFilters"
        :key="item.id"
        type="button"
        :aria-pressed="item.active"
        @click="filters.selectTimeFilter(item.id)"
      >
        {{ t(item.labelKey) }}
      </button>
    </SC_Chips>
    <OrbitSwitch
      :label="t('sidebar.liveFeed')"
      :description="t('sidebar.liveFeedHint')"
      :disabled="filters.topFirst"
      :model-value="filters.liveFeed"
      @update:model-value="filters.toggleLiveFeed()"
    />
    <h3>{{ t('sidebar.feedLanguage') }}</h3>
    <p>{{ t('sidebar.feedLanguageHint') }}</p>
    <SC_Chips>
      <button
        v-for="lang in SUPPORTED_LOCALES"
        :key="lang"
        :lang="lang"
        type="button"
        :aria-pressed="ui.contentLanguages.includes(lang)"
        @click="toggle(lang)"
      >
        {{ LOCALE_NAMES[lang] }}
      </button>
    </SC_Chips>
    <h3>{{ t('sidebar.minReputation') }}</h3>
    <p>{{ t('sidebar.minReputationHint') }}</p>
    <SC_Chips>
      <button
        type="button"
        :aria-pressed="filters.minReputation === null"
        @click="filters.setMinReputation(null)"
      >
        {{ t('sidebar.minReputationAny') }}
      </button>
      <button
        v-for="n in REPUTATION_PRESETS"
        :key="n"
        type="button"
        :aria-pressed="filters.minReputation === n"
        @click="filters.setMinReputation(n)"
      >
        {{ t('sidebar.minReputationFrom', { n: formatTopReputation(n) }) }}
      </button>
    </SC_Chips>
    <label
      >{{ t('sidebar.minReputationValue')
      }}<input
        type="number"
        v-bind="MIN_REPUTATION_RANGE"
        :value="filters.minReputation"
        :placeholder="t('sidebar.minReputationAny')"
        @change="setMin"
        @keydown.enter="setMin"
    /></label>
  </SC_Settings>
</template>
