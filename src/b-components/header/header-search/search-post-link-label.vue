<template>
  <SC_ItemPrimary>{{ title }}</SC_ItemPrimary>
  <SC_ItemSecondary v-if="detail">{{ detail }}</SC_ItemSecondary>
</template>

<script setup lang="ts">
import { toRef } from 'vue'
import type { searchPostLink } from '@/features/search/search-post-link'
import { useLinkLabel } from '@/features/search/use-link-label'
import { SC_ItemPrimary, SC_ItemSecondary } from './styled'

const props = defineProps<{ link: NonNullable<ReturnType<typeof searchPostLink>> }>()
const { title, detail } = useLinkLabel(toRef(props, 'link'))
</script>
