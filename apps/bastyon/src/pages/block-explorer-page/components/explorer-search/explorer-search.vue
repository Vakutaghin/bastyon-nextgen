<template>
  <div>
    <SC_SearchWrapper ref="wrapperRef">
      <SC_ExplorerSearch @submit.prevent="submit">
        <SC_ExplorerSearchInput
          v-model="query"
          type="text"
          :placeholder="placeholder ?? t('explorerPage.searchPlaceholder')"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          @focus="focused = true"
          @keydown.escape="focused = false"
        />
        <SC_ExplorerSearchHint v-if="hintLabel">{{ hintLabel }}</SC_ExplorerSearchHint>
        <SC_ExplorerSearchButton type="submit" :disabled="!canSubmit || resolving">
          {{ resolving ? t('explorerPage.searchSubmitting') : t('explorerPage.searchSubmit') }}
        </SC_ExplorerSearchButton>
      </SC_ExplorerSearch>

      <SC_SuggestionsDropdown v-if="dropdownVisible" v-anchored="{ ...FIELD_LIST, offset: 6 }">
        <SC_SuggestionsHeader>
          <span>{{ t('explorerPage.searchSuggestionsTitle') }}</span>
          <SC_ClearAllBtn type="button" @click="onClearAll">
            {{ t('explorerPage.searchClearAll') }}
          </SC_ClearAllBtn>
        </SC_SuggestionsHeader>
        <SC_SuggestionItem
          v-for="entry in suggestions"
          :key="`${entry.kind}-${entry.value}`"
          type="button"
          @click="pickSuggestion(entry)"
        >
          <SC_KindBadge :kind="entry.kind">{{ kindLabel(entry.kind) }}</SC_KindBadge>
          <SC_SuggestionValue :title="entry.value">{{
            shortenValue(entry.value)
          }}</SC_SuggestionValue>
          <SC_SuggestionAge>{{ ageLabel(entry.lastVisitedAt) }}</SC_SuggestionAge>
          <SC_RemoveItemBtn
            type="button"
            :title="t('explorerPage.searchRemoveFromHistory')"
            @click.stop="onRemoveEntry(entry)"
          >
            ×
          </SC_RemoveItemBtn>
        </SC_SuggestionItem>
      </SC_SuggestionsDropdown>
    </SC_SearchWrapper>

    <SC_ExplorerSearchError v-if="errorMessage">
      {{ errorMessage }}
    </SC_ExplorerSearchError>
  </div>
</template>

<script setup lang="ts">
import { useChainSearch } from '@/features/explorer/use-chain-search'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { FIELD_LIST, vAnchored } from '@/components/ui-core/anchored'
import {
  SC_ExplorerSearch,
  SC_ExplorerSearchInput,
  SC_ExplorerSearchHint,
  SC_ExplorerSearchButton,
  SC_ExplorerSearchError,
  SC_SearchWrapper,
  SC_SuggestionsDropdown,
  SC_SuggestionsHeader,
  SC_ClearAllBtn,
  SC_SuggestionItem,
  SC_KindBadge,
  SC_SuggestionValue,
  SC_SuggestionAge,
  SC_RemoveItemBtn,
} from './explorer-search.styled'

defineProps<{
  placeholder?: string
}>()

const { t } = useI18n()
const router = useRouter()
const {
  query,
  resolving,
  errorMessage,
  focused,
  canSubmit,
  hintLabel,
  suggestions,
  dropdownVisible,
  kindLabel,
  shortenValue,
  ageLabel,
  pickSuggestion,
  onRemoveEntry,
  onClearAll,
  submit,
} = useChainSearch((kind, value) => {
  const param = kind === 'block' ? 'hashOrHeight' : kind === 'tx' ? 'txid' : 'address'
  void router.push({ name: 'explorer-' + kind, params: { [param]: value } })
})
</script>
