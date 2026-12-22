<script setup lang="ts">
import { BookOpen, FileText } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import type { HelpLibrary } from '@/helpers/help/help-types'
import { plainText } from '@/helpers/help/help-markdown'
import HelpBlocks from './help-blocks.vue'
import { SC_Reading } from './reading.styled'
import { SC_Books } from './styled'
const props = defineProps<{ library: HelpLibrary; compact?: boolean }>()
const { t } = useI18n()
const preview = 8
function lead(id: string) {
  const first = props.library.topics.get(id)?.blocks[0]
  return first?.t === 'p' ? plainText(first.c) : ''
}
</script>
<template>
  <div>
    <SC_Reading>
      <h2 class="headline">{{ library.title }}</h2>
      <HelpBlocks :blocks="library.intro" />
    </SC_Reading>
    <SC_Books v-if="!compact">
      <section v-for="book in library.toc" :key="book.id">
        <RouterLink :to="'/help/' + book.id">
          <BookOpen v-if="book.children.length" :size="20" /><FileText v-else :size="20" />{{
            book.label
          }}
        </RouterLink>
        <RouterLink
          v-for="child in book.children.slice(0, preview)"
          :key="child.id"
          :to="'/help/' + child.id"
          >{{ child.label }}</RouterLink
        >
        <RouterLink v-if="book.children.length > preview" :to="'/help/' + book.id">{{
          t('help.home.more', { n: book.children.length - preview })
        }}</RouterLink>
        <p v-else-if="!book.children.length">{{ lead(book.id) }}</p>
      </section>
    </SC_Books>
  </div>
</template>
