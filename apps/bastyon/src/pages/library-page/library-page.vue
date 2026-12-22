<template>
  <SC_SectionWork>
    <SC_SectionPage :class="{ narrow: kind !== 'video' }">
      <SC_SectionHead>
        <SC_SectionTitle>
          <component :is="kindIcon" />
          <template v-if="!renaming">{{ title }}</template>
          <SC_RenameForm v-else @submit.prevent="saveName">
            <input v-model="name" maxlength="100" :aria-label="t('library.newPlaylistName')" />
            <Button type="primary" html-type="submit" :disabled="!name.trim()">{{
              t('library.save')
            }}</Button>
            <Button @click="renaming = false">{{ t('library.cancel') }}</Button>
          </SC_RenameForm>
        </SC_SectionTitle>
        <SC_HeadActions v-if="exists && !renaming && !replacing">
          <Button @click="edit">{{ t('collections.edit') }}</Button>
          <Button @click="startRename">
            <template #icon><EditOutlined /></template>
            {{ t('library.rename') }}
          </Button>
          <Button data-testid="library-make-public" @click="makePublic(listId)">
            <template #icon><GlobalOutlined /></template>
            {{ t('lists.makePublic') }}
          </Button>
          <Button danger @click="confirmDelete">
            <template #icon><DeleteOutlined /></template>
            {{ t('library.delete') }}
          </Button>
        </SC_HeadActions>
      </SC_SectionHead>
      <SC_Back>
        <router-link to="/collections">← {{ t('shelf.title') }}</router-link>
      </SC_Back>
      <SC_Replacing v-if="replacing" role="status">{{ t('lists.publishingNote') }}</SC_Replacing>

      <SC_Empty v-if="!exists">
        <p>{{ t('library.notFound') }}</p>
      </SC_Empty>
      <LibraryListView v-else :list-id="listId" :kind="kind" />
    </SC_SectionPage>
  </SC_SectionWork>
</template>

<script setup lang="ts">
// Страница личного плейлиста или коллекции: переименовать, сделать публичным
// (окно «Создать» с теми же записями), удалить. Встроенные списки сюда не
// ведут — это вкладки разделов и лента «Избранное» (редиректы в router).

import Modal from '@/components/modal'
import Button from '@/components/button'
import {
  AudioPlaylistIcon,
  CollectionIcon,
  DeleteOutlined,
  EditOutlined,
  GlobalOutlined,
  VideoPlaylistIcon,
} from '@/components/icons'
import LibraryListView from '@/b-components/media/library-list/library-list-view.vue'
import {
  SC_Empty,
  SC_SectionHead,
  SC_SectionPage,
  SC_SectionTitle,
  SC_SectionWork,
} from '../media-section/media-section.styled'
import { SC_Back, SC_HeadActions, SC_RenameForm, SC_Replacing } from './library-page.styled'

import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePrivateCollection } from '@/features/media/collections/use-private-collection'
const { t } = useI18n()
const {
  listId,
  kind,
  exists,
  replacing,
  title,
  renaming,
  name,
  startRename,
  saveName,
  confirmDelete,
  makePublic,
  edit,
} = usePrivateCollection((options) => Modal.confirm(options))
const kindIcon = computed<Component>(() =>
  kind.value === 'audio'
    ? AudioPlaylistIcon
    : kind.value === 'posts'
      ? CollectionIcon
      : VideoPlaylistIcon
)
</script>
