<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useHelpPageContext } from '@/features/help/use-help-page'
import { useHelpIndex } from '@/features/help/use-help-index'
import OrbitField from '../controls/orbit-field.vue'
const { t } = useI18n()
const { indexFilter, whereIs } = useHelpPageContext()
const { entries, expanded, choose, multi, titleOf, openFirst } = useHelpIndex()
</script>
<template>
  <OrbitField
    type="search"
    v-model="indexFilter"
    :label="t('help.index.placeholder')"
    :placeholder="t('help.index.placeholder')"
    hide-label
    @keydown.enter.prevent="openFirst"
  />
  <p v-if="!entries.length" role="status">{{ t('help.index.empty') }}</p>
  <template v-for="entry of entries" :key="entry.keyword">
    <button
      :aria-expanded="multi(entry) ? expanded === entry.keyword : undefined"
      @click="choose(entry)"
    >
      {{ entry.keyword
      }}<small v-if="multi(entry)">{{ t('help.index.topics', { n: entry.topics.length }) }}</small>
    </button>
    <template v-if="expanded === entry.keyword">
      <RouterLink v-for="id of entry.topics" :key="id" :to="'/help/' + id"
        >{{ titleOf(id) }}<small>{{ whereIs(id) }}</small></RouterLink
      >
    </template>
  </template>
</template>
