<script setup lang="ts">
import { toRef } from 'vue'
import { Link2 } from '@lucide/vue'
import type { searchPostLink } from '@/features/search/search-post-link'
import { useLinkLabel } from '@/features/search/use-link-label'
import SearchRow from './search-row.vue'
const props = defineProps<{ link: NonNullable<ReturnType<typeof searchPostLink>> }>()
const { title, detail } = useLinkLabel(toRef(props, 'link'))
</script>
<template>
  <SearchRow :title="title" :detail="detail"
    ><template #icon><Link2 :size="18" /></template
  ></SearchRow>
</template>
