<template>
  <SC_PaneInput>
    <Input
      v-model:value="page.indexFilter.value"
      allow-clear
      :placeholder="t('help.index.placeholder')"
      @press-enter="openFirst"
    />
  </SC_PaneInput>
  <SC_List v-if="entries.length">
    <li v-for="entry in entries" :key="entry.keyword">
      <SC_ItemButton
        type="button"
        :aria-expanded="multi(entry) ? expanded === entry.keyword : undefined"
        @click="choose(entry)"
      >
        <span>{{ entry.keyword }}</span>
        <SC_Count v-if="multi(entry)">{{
          t('help.index.topics', { n: entry.topics.length })
        }}</SC_Count>
      </SC_ItemButton>
      <!-- Слово встречается в нескольких статьях — выбрать, как «Найденные разделы» в CHM. -->
      <SC_SubList v-if="multi(entry) && expanded === entry.keyword">
        <li v-for="id in entry.topics" :key="id">
          <SC_Result :href="topicPath(id)" @click="open($event, id)">
            <SC_ResultTitle>{{ titleOf(id) }}</SC_ResultTitle>
            <SC_ResultWhere v-if="page.whereIs(id)">{{ page.whereIs(id) }}</SC_ResultWhere>
          </SC_Result>
        </li>
      </SC_SubList>
    </li>
  </SC_List>
  <SC_Empty v-else>{{ t('help.index.empty') }}</SC_Empty>
</template>

<script setup lang="ts">
import { useHelpIndex } from '@/features/help/use-help-index'
// «Указатель»: ключевые слова статей и их заголовки по алфавиту. Фильтр по
// мере набора: сначала слова, которые начинаются с набранного.
import { useI18n } from 'vue-i18n'
import Input from '@/components/input'
import { topicPath } from '@/features/help/help-view'
import { useHelpPageContext } from '@/features/help/use-help-page'
import {
  SC_Count,
  SC_Empty,
  SC_ItemButton,
  SC_List,
  SC_PaneInput,
  SC_Result,
  SC_ResultTitle,
  SC_ResultWhere,
  SC_SubList,
} from '../help-page.styled'

const { t } = useI18n()
const page = useHelpPageContext()
const { entries, expanded, multi, titleOf, choose, open, openFirst } = useHelpIndex()
</script>
