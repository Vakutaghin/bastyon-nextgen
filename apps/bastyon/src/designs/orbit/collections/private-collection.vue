<script setup lang="ts">
import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Globe, SquarePen, Trash2 } from '@lucide/vue'
import { usePrivateCollection } from '@/features/media/collections/use-private-collection'
import type { DialogOptions } from '@/services/dialog-types'
import Confirmation from '../actions/confirmation.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import OrbitButton from '../controls/orbit-button.vue'
import LibraryView from './library-view.vue'
import { kindIcons } from './icons'
import { SC_Box } from './styled'
defineEmits<{ filter: [] }>()
const { t } = useI18n()
const question = shallowRef<DialogOptions>()
const { listId, kind, exists, replacing, title, confirmDelete, makePublic, edit } =
  usePrivateCollection((options) => (question.value = options))
</script>
<template>
  <SC_Stream>
    <SC_Box>
      <router-link to="/collections"><ArrowLeft :size="16" /> {{ t('shelf.title') }}</router-link>
      <h2 v-if="exists"><component :is="kindIcons[kind]" /> {{ title }}</h2>
      <small v-if="replacing" role="status">{{ t('lists.publishingNote') }}</small>
      <div v-else-if="exists" class="line">
        <OrbitButton variant="soft" @click="edit"
          ><SquarePen :size="18" />{{ t('collections.edit') }}</OrbitButton
        >
        <OrbitButton variant="ghost" data-testid="library-make-public" @click="makePublic(listId)"
          ><Globe :size="18" />{{ t('lists.makePublic') }}</OrbitButton
        >
        <OrbitButton
          variant="ghost"
          :icon-label="t('library.delete')"
          :title="t('library.delete')"
          @click="confirmDelete"
          ><Trash2 :size="18"
        /></OrbitButton>
      </div>
    </SC_Box>
    <LibraryView v-if="exists" :list-id="listId" :kind="kind" @filter="$emit('filter')" />
    <SC_Notice v-else>{{ t('library.notFound') }}</SC_Notice>
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
  </SC_Stream>
</template>
