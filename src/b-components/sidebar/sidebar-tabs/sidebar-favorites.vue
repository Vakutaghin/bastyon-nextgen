<template>
  <SC_FavoritesSection v-if="items.length > 0" :class="{ collapsed }">
    <SC_FavoritesItem
      v-for="fav in items"
      :key="fav.id"
      :active="isActive(fav.id)"
      type="button"
      :title="fav.name"
      @click="open(fav.id)"
    >
      <SC_FavIconWrap>
        <SC_FavIcon
          v-if="!brokenIcons.has(fav.id)"
          :src="fav.icon"
          :alt="fav.name"
          @error="brokenIcons.add(fav.id)"
        />
        <SC_FavIconFallback v-else>
          {{ initials(fav.name) }}
        </SC_FavIconFallback>
      </SC_FavIconWrap>
      <SC_FavLabel v-if="!collapsed">{{ fav.name }}</SC_FavLabel>
    </SC_FavoritesItem>
  </SC_FavoritesSection>
</template>

<script setup lang="ts">
import {
  SC_FavoritesSection,
  SC_FavoritesItem,
  SC_FavIconWrap,
  SC_FavIcon,
  SC_FavIconFallback,
  SC_FavLabel,
} from './styled'

defineProps<{ collapsed?: boolean }>()
import { usePinnedApps } from '@/features/mini-apps/use-pinned-apps'
const { items, brokenIcons, isActive, open, initials } = usePinnedApps()
</script>
