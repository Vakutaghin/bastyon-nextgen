<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useHelpPageContext } from '@/features/help/use-help-page'
import { useHelpSearch } from '@/features/help/use-help-search'
import OrbitField from '../controls/orbit-field.vue'
const { t } = useI18n()
const { searchQuery, whereIs } = useHelpPageContext()
const { hits, query, openFirst } = useHelpSearch()
</script>
<template>
  <OrbitField
    type="search"
    v-model="searchQuery"
    :label="t('help.search.placeholder')"
    :placeholder="t('help.search.placeholder')"
    hide-label
    @keydown.enter.prevent="openFirst"
  />
  <p v-if="!query || !hits.length" role="status">
    {{ t(query ? 'help.search.empty' : 'help.search.hint') }}
  </p>
  <RouterLink
    v-for="hit in hits"
    :key="hit.id"
    :to="{ path: '/help/' + hit.id, query: { hl: query } }"
  >
    <strong>{{ hit.title }}</strong>
    <small>{{ whereIs(hit.id) }}</small>
    <span
      ><template v-for="(part, i) of hit.snippet" :key="i"
        ><mark v-if="part.mark">{{ part.text }}</mark
        ><template v-else>{{ part.text }}</template></template
      ></span
    >
  </RouterLink>
</template>
