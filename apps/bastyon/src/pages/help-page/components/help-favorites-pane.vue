<template>
  <SC_ItemButton v-if="canAddCurrent" type="button" @click="help.toggleFavorite(current as string)">
    <StarOutlined />
    <span>{{ t('help.favorites.addCurrent') }}</span>
  </SC_ItemButton>
  <SC_List v-if="items.length">
    <li v-for="id in items" :key="id">
      <SC_FavoriteRow>
        <SC_Result :href="topicPath(id)" @click="open($event, id)">
          <SC_ResultTitle>{{ titleOf(id) }}</SC_ResultTitle>
          <SC_ResultWhere v-if="page.whereIs(id)">{{ page.whereIs(id) }}</SC_ResultWhere>
        </SC_Result>
        <SC_Toggle
          type="button"
          :aria-label="t('help.favorites.remove')"
          :title="t('help.favorites.remove')"
          @click="help.toggleFavorite(id)"
        >
          <CloseOutlined />
        </SC_Toggle>
      </SC_FavoriteRow>
    </li>
  </SC_List>
  <SC_Empty v-else>{{ t('help.favorites.empty') }}</SC_Empty>
</template>

<script setup lang="ts">
import { useHelpFavorites } from '@/features/help/use-help-favorites'
// «Избранное»: статьи, отмеченные звёздочкой, — на этом устройстве.
import { useI18n } from 'vue-i18n'
import { CloseOutlined, StarOutlined } from '@/components/icons'
import { topicPath } from '@/features/help/help-view'
import { useHelpPageContext } from '@/features/help/use-help-page'
import {
  SC_Empty,
  SC_FavoriteRow,
  SC_ItemButton,
  SC_List,
  SC_Result,
  SC_ResultTitle,
  SC_ResultWhere,
  SC_Toggle,
} from '../help-page.styled'

const { t } = useI18n()
const page = useHelpPageContext()
const { current, canAddCurrent, items, titleOf, open, help } = useHelpFavorites()
</script>
