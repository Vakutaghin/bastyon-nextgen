<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationResolved } from 'vue-router'
import { useCatalogResults } from '../../composables/catalog-results'
import { useMarketI18n as useI18n } from '../../i18n'
import UiButton from '../../ui/UiButton.vue'
import { showToast } from '../../ui/toast'

const props = defineProps<{ source: RouteLocationResolved }>()
const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const { filters, list } = useCatalogResults(() => props.source)
const ids = computed(() => list.offers.value.flatMap((offer) => (offer.hash ? [offer.hash] : [])))
const index = computed(() => ids.value.indexOf(String(route.params.id)))
const previous = computed(() => ids.value[index.value - 1])
const next = computed(() => (index.value >= 0 ? ids.value[index.value + 1] : undefined))
const waiting = ref(false)
const backLabel = computed(() =>
  t(filters.value.search ? 'catalog.backToResults' : 'catalog.backToList')
)

// Leave just one offer in history, so Back always returns to the scrolled list.
function open(id: string | undefined) {
  if (id) void router.replace({ name: 'barterItem', params: { id } })
}

function forward() {
  if (next.value) return open(next.value)
  if (!list.hasMore.value || waiting.value) return
  waiting.value = true
  if (!list.loadingMore.value) list.more()
}

// Local filters may hide a whole page. Wait for automatic follow-up pages too.
watch(
  [next, list.loadingMore, list.moreError],
  () => {
    if (!waiting.value) return
    if (!next.value && list.loadingMore.value) return
    waiting.value = false
    if (next.value) open(next.value)
    else if (list.moreError.value) showToast(t('list.moreError'), { kind: 'error' })
  },
  { flush: 'post' }
)
</script>

<template>
  <nav class="results" :aria-label="t('catalog.offers')" data-testid="catalog-navigation">
    <div class="container results__bar">
      <UiButton
        variant="ghost"
        icon="back"
        class="results__back"
        :label="backLabel"
        @click="router.back()"
      >
        <span>{{ backLabel }}</span>
      </UiButton>
      <template v-if="index >= 0 && (ids.length > 1 || list.hasMore.value)">
        <UiButton
          variant="neutral"
          icon="chevron-left"
          :label="t('catalog.previousOffer')"
          :title="t('catalog.previousOffer')"
          :disabled="!previous || waiting"
          @click="open(previous)"
        />
        <span class="results__position" aria-live="polite">
          {{ t('catalog.position', { index: index + 1, total: ids.length })
          }}{{ list.hasMore.value ? '+' : '' }}
        </span>
        <UiButton
          variant="neutral"
          icon="chevron-right"
          :label="t('catalog.nextOffer')"
          :title="t('catalog.nextOffer')"
          :disabled="!next && !list.hasMore.value"
          :loading="waiting"
          @click="forward"
        />
      </template>
    </div>
  </nav>
</template>

<style scoped>
.results {
  position: sticky;
  top: 0;
  z-index: calc(var(--z-header) - 1);
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}
.results__bar {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: calc(var(--catalog-nav-height) - 1px);
  padding-block: 6px;
  padding-right: max(var(--page-pad), var(--host-corner, 0px));
}
.results__back {
  min-width: 0;
  margin-right: auto;
  margin-left: -8px;
}
.results__back span {
  white-space: normal;
  text-align: left;
  line-height: 1.15;
}
.results__back :deep(svg) {
  flex: none;
}
.results__position {
  white-space: nowrap;
  color: var(--text2);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 767px) {
  .shell__mobile-top + .shell__main .results {
    top: 57px;
  }
}
@media (max-width: 480px) {
  .results__bar {
    gap: 4px;
    padding-left: 8px;
    padding-right: max(8px, var(--host-corner, 0px));
  }
  .results__back {
    padding-inline: 8px;
    margin-left: 0;
    font-size: 14px;
  }
  .results__position {
    font-size: 12px;
  }
}
</style>
