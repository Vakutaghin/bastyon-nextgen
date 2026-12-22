<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, Search, X } from '@lucide/vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitList from '../controls/orbit-list.vue'
import { SC_Results } from './search.styled'

defineProps<{
  items: readonly { id: string; label: string; detail?: string }[]
  recent: boolean
  busy?: boolean
  error?: string
}>()
const emit = defineEmits<{
  select: [id: string]
  submit: [query: string]
  remove: [id: string]
  clear: []
  retry: []
}>()
const query = defineModel<string>({ required: true })
const { t } = useI18n()
const form = ref<HTMLElement>()
function move(event: KeyboardEvent) {
  if (event.isComposing) return
  const fields = Array.from(
    form.value?.querySelectorAll<HTMLElement>('input,button[data-result]') ?? []
  )
  if (fields.length < 2) return
  event.preventDefault()
  const i = fields.indexOf(document.activeElement as HTMLElement)
  const delta = event.key === 'ArrowDown' ? 1 : -1
  fields[(i + delta + fields.length) % fields.length]?.focus()
}
</script>

<template>
  <form
    ref="form"
    role="search"
    @submit.prevent="query.trim() && emit('submit', query.trim())"
    @keydown.down="move"
    @keydown.up="move"
  >
    <OrbitField
      v-model="query"
      :label="t('search.title')"
      hide-label
      type="search"
      autocomplete="off"
      enterkeyhint="search"
      data-autofocus
      :placeholder="t('search.placeholder')"
    >
      <template #prefix><Search :size="19" aria-hidden="true" /></template>
      <template #suffix
        ><OrbitButton type="submit" :disabled="!query.trim()" :icon-label="t('a11y.search')"
          ><ArrowRight :size="18" /></OrbitButton
      ></template>
    </OrbitField>
    <SC_Results>
      <header v-if="recent">
        {{ t('search.recent')
        }}<OrbitButton variant="ghost" @click="emit('clear')">{{ t('search.clear') }}</OrbitButton>
      </header>
      <OrbitList :items="items" :label="t('search.title')" :busy="busy" :error="error">
        <template #default="{ item }">
          <div>
            <button data-result type="button" @click="emit('select', item.id)">
              {{ item.label }}<small v-if="item.detail">{{ item.detail }}</small>
            </button>
            <OrbitButton
              v-if="recent"
              variant="ghost"
              :icon-label="t('search.removeFromHistory')"
              @click="emit('remove', item.id)"
              ><X :size="17"
            /></OrbitButton>
          </div>
        </template>
        <template #empty>{{ t(query.trim() ? 'search.noResults' : 'search.hint') }}</template>
        <template #retry
          ><OrbitButton @click="emit('retry')">{{ t('postCard.retry') }}</OrbitButton></template
        >
      </OrbitList>
    </SC_Results>
  </form>
</template>
