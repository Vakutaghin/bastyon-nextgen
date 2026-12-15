<template>
  <SC_PaneInput>
    <Input
      v-model:value="page.searchQuery.value"
      allow-clear
      :placeholder="t('help.search.placeholder')"
      @press-enter="openFirst"
    />
  </SC_PaneInput>
  <SC_PaneHint v-if="!query">{{ t('help.search.hint') }}</SC_PaneHint>
  <SC_List v-else-if="hits.length">
    <li v-for="hit in hits" :key="hit.id">
      <SC_Result :href="topicPath(hit.id)" @click="open($event, hit.id)">
        <SC_ResultTitle>{{ hit.title }}</SC_ResultTitle>
        <SC_ResultWhere v-if="page.whereIs(hit.id)">{{ page.whereIs(hit.id) }}</SC_ResultWhere>
        <SC_ResultSnippet>
          <template v-for="(part, i) in hit.snippet" :key="i">
            <mark v-if="part.mark">{{ part.text }}</mark>
            <template v-else>{{ part.text }}</template>
          </template>
        </SC_ResultSnippet>
      </SC_Result>
    </li>
  </SC_List>
  <SC_Empty v-else>{{ t('help.search.empty') }}</SC_Empty>
</template>

<script setup lang="ts">
import { useHelpSearch } from '@/features/help/use-help-search'
// «Поиск» по тексту всех статей с учётом окончаний. Открытая из выдачи статья
// подсвечивает найденные слова (`?hl=`), как в CHM.
import { useI18n } from 'vue-i18n'
import Input from '@/components/input'
import { topicPath } from '@/features/help/help-view'
import { useHelpPageContext } from '@/features/help/use-help-page'
import {
  SC_Empty,
  SC_List,
  SC_PaneHint,
  SC_PaneInput,
  SC_Result,
  SC_ResultSnippet,
  SC_ResultTitle,
  SC_ResultWhere,
} from '../help-page.styled'

const { t } = useI18n()
const page = useHelpPageContext()
const { hits, query, open, openFirst } = useHelpSearch()
</script>
