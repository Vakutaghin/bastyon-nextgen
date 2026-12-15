<script setup lang="ts">
import { Star, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useHelpPageContext } from '@/features/help/use-help-page'
import { useHelpFavorites } from '@/features/help/use-help-favorites'
const { t } = useI18n()
const { whereIs } = useHelpPageContext()
const { current, canAddCurrent, items, titleOf, help } = useHelpFavorites()
</script>
<template>
  <button v-if="canAddCurrent && current" @click="help.toggleFavorite(current)">
    <Star :size="16" />{{ t('help.favorites.addCurrent') }}
  </button>
  <p v-if="!items.length">{{ t('help.favorites.empty') }}</p>
  <div class="row" v-for="id of items" :key="id">
    <RouterLink :to="'/help/' + id"
      >{{ titleOf(id) }}<small>{{ whereIs(id) }}</small></RouterLink
    >
    <button :aria-label="t('help.favorites.remove')" @click="help.toggleFavorite(id)">
      <X :size="16" />
    </button>
  </div>
</template>
