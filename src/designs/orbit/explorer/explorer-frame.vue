<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import {
  Blocks,
  ChartSpline,
  Wallet,
  Network,
  Layers,
  SlidersHorizontal,
  CircleHelp,
  Search,
  X,
  Radio,
} from '@lucide/vue'
import { useChainSearch } from '@/features/explorer/use-chain-search'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import { useFeedPage } from '../feed/use-feed-page'
import { SC_Stream } from '../feed/styled'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Header } from './styled'
defineProps<{ connected: boolean }>()
const { state, command, dialog } = useFeedPage(true)
const { t } = useI18n()
const router = useRouter()
function blur(event: FocusEvent) {
  if (
    event.currentTarget instanceof HTMLElement &&
    !event.currentTarget.contains(event.relatedTarget as Node | null)
  )
    focused.value = false
}
const modeKey = 'bastyon.explorer.detailed.v1'
const detailed = ref(false)
try {
  detailed.value = localStorage.getItem(modeKey) === '1'
} catch {
  /* Storage may be unavailable. */
}
function setMode(value: boolean) {
  detailed.value = value
  try {
    localStorage.setItem(modeKey, value ? '1' : '0')
  } catch {
    /* Keep the current view. */
  }
}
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
  void router.push({ path: '/explorer/' + kind + '/' + encodeURIComponent(value) })
})
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <SC_Stream data-testid="explorer">
      <SC_Header>
        <div class="toolbar">
          <div class="bar">
            <div class="modes">
              <OrbitButton
                v-for="(icon, i) in [Layers, SlidersHorizontal]"
                :key="i"
                :variant="detailed === !!i ? 'primary' : 'ghost'"
                :aria-pressed="detailed === !!i"
                @click="setMode(!!i)"
                ><component :is="icon" :size="16" />{{
                  t(i ? 'explorerPage.detailed' : 'explorerPage.simple')
                }}</OrbitButton
              >
            </div>
            <div class="connection">
              <small
                :class="{ online: connected }"
                :title="t(connected ? 'explorerPage.liveTooltipOn' : 'explorerPage.liveTooltipOff')"
                ><Radio :size="15" />{{
                  t(connected ? 'explorerPage.live' : 'explorerPage.offline')
                }}</small
              >
              <TopicLink topic="explorer" :aria-label="t('routes.help')"
                ><CircleHelp :size="19"
              /></TopicLink>
            </div>
          </div>
          <nav :aria-label="t('explorerPage.tabsLabel')">
            <RouterLink to="/explorer"
              ><Blocks :size="17" />{{ t('explorerPage.tabOverview') }}</RouterLink
            >
            <RouterLink to="/explorer/stats"
              ><ChartSpline :size="17" />{{ t('explorerPage.tabStats') }}</RouterLink
            >
            <RouterLink to="/explorer/wallets"
              ><Wallet :size="17" />{{ t('explorerPage.tabWallets') }}</RouterLink
            >
            <RouterLink to="/explorer/network"
              ><Network :size="17" />{{ t('explorerPage.tabNetwork') }}</RouterLink
            >
          </nav>
        </div>
        <div ref="wrapperRef" @keydown.esc="focused = false" @focusout="blur">
          <form role="search" @submit.prevent="submit">
            <Search :size="18" />
            <input
              v-model="query"
              :placeholder="t('explorerPage.searchPlaceholder')"
              :aria-label="t('explorerPage.searchPlaceholder')"
              @focus="focused = true"
              @input="focused = true"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
            />
            <small v-if="hintLabel">{{ hintLabel }}</small>
            <OrbitButton type="submit" :busy="resolving" :disabled="!canSubmit">{{
              t(resolving ? 'explorerPage.searchSubmitting' : 'explorerPage.searchSubmit')
            }}</OrbitButton>
          </form>
          <p v-if="errorMessage" role="alert">{{ errorMessage }}</p>
          <div v-if="dropdownVisible" class="history" @mousedown.prevent>
            <div class="bar">
              <strong>{{ t('explorerPage.searchSuggestionsTitle') }}</strong
              ><OrbitButton variant="ghost" @click="onClearAll">{{
                t('explorerPage.searchClearAll')
              }}</OrbitButton>
            </div>
            <div v-for="entry in suggestions" :key="entry.kind + entry.value" class="bar">
              <button class="entry" :title="entry.value" @click="pickSuggestion(entry)">
                <b>{{ kindLabel(entry.kind) }}</b
                ><code>{{ shortenValue(entry.value) }}</code
                ><small>{{ ageLabel(entry.lastVisitedAt) }}</small>
              </button>
              <OrbitButton
                variant="ghost"
                :icon-label="t('explorerPage.searchRemoveFromHistory')"
                @click="onRemoveEntry(entry)"
                ><X :size="16"
              /></OrbitButton>
            </div>
          </div>
        </div>
      </SC_Header>
      <slot :detailed="detailed" />
    </SC_Stream>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
