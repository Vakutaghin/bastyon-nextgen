<template>
  <Modal :open="store.isOpen" :width="460" :centered="true" :footer="null" @cancel="store.close()">
    <template #title>
      {{ t('collections.addToEllipsis') }} <HelpLink topic="collections#add" />
    </template>
    <SC_Body v-if="target" data-testid="add-to-list">
      <SC_Preview v-if="target.title">«{{ target.title }}»</SC_Preview>

      <SC_Section><LockOutlined /> {{ t('lists.visibility.private') }}</SC_Section>
      <SC_Row
        type="button"
        role="menuitemcheckbox"
        :aria-checked="library.isFavorite(target.postId)"
        data-testid="add-to-favorites"
        @click="toggleFavorite"
      >
        <SC_Check :class="{ on: library.isFavorite(target.postId) }"><CheckOutlined /></SC_Check>
        <SC_RowText>
          {{ t('library.favorites') }}
          <SC_RowSub>{{ t('lists.favoritesSub') }}</SC_RowSub>
        </SC_RowText>
      </SC_Row>
      <SC_Row
        v-if="mediaKind === 'video'"
        type="button"
        role="menuitemcheckbox"
        :aria-checked="library.has(WATCH_LATER, target.postId)"
        @click="toggleLibrary(WATCH_LATER)"
      >
        <SC_Check :class="{ on: library.has(WATCH_LATER, target.postId) }"
          ><CheckOutlined
        /></SC_Check>
        <SC_RowText>{{ t('library.watchLater') }}</SC_RowText>
      </SC_Row>
      <SC_Row
        v-for="id in privateLists"
        :key="id"
        type="button"
        role="menuitemcheckbox"
        :aria-checked="library.has(id, target.postId)"
        @click="toggleLibrary(id)"
      >
        <SC_Check :class="{ on: library.has(id, target.postId) }"><CheckOutlined /></SC_Check>
        <SC_RowText>
          {{ library.nameOf(id) || t('library.untitledPlaylist') }}
          <SC_RowSub>{{ subOf(library.kindOf(id) ?? 'posts', library.ids(id).length) }}</SC_RowSub>
        </SC_RowText>
      </SC_Row>

      <SC_Section><GlobalOutlined /> {{ t('lists.visibility.public') }}</SC_Section>
      <SC_Hint>{{ t('collections.publicHint') }}</SC_Hint>

      <SC_Status v-if="loadingPublic">{{ t('collections.loading') }}</SC_Status>
      <SC_Row
        v-for="c in publicLists"
        :key="c.txid"
        type="button"
        role="menuitemcheckbox"
        :aria-checked="c.contentIds.includes(target.postId)"
        :disabled="!canToggle(c)"
        @click="togglePublic(c)"
      >
        <SC_Check :class="{ on: c.contentIds.includes(target.postId) }"><CheckOutlined /></SC_Check>
        <SC_RowText>
          {{ c.caption || t('media.untitled') }}
          <SC_RowSub>{{ subOf(c.kind, c.contentIds.length) }}</SC_RowSub>
        </SC_RowText>
        <SC_RowNote>
          <template v-if="c.queued || collections.busy(c.txid)">{{
            t('collections.waitingBlock')
          }}</template>
          <template v-else-if="editsLeft[c.txid] !== undefined">
            {{ t('collections.editsLeft', { n: editsLeft[c.txid], max: EDIT_LIMIT }) }}
          </template>
        </SC_RowNote>
      </SC_Row>
      <SC_Status v-if="!loadingPublic && !publicLists.length">
        {{ t('lists.noPublic') }}
      </SC_Status>

      <SC_LinkButton type="button" data-testid="add-to-new-list" @click="createNew">
        <PlusOutlined /> {{ t('lists.newList') }}
      </SC_LinkButton>
    </SC_Body>
  </Modal>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import { CheckOutlined, GlobalOutlined, LockOutlined, PlusOutlined } from '@/components/icons'
import HelpLink from '@/b-components/help/help-link.vue'
import { WATCH_LATER } from '@/services/media-library/media-library-doc'
import { useListPicker, EDIT_LIMIT } from '@/features/posts/card/use-list-picker'
import {
  SC_Body,
  SC_Check,
  SC_Hint,
  SC_LinkButton,
  SC_Preview,
  SC_Row,
  SC_RowNote,
  SC_RowSub,
  SC_RowText,
  SC_Section,
  SC_Status,
} from './add-to-list-modal.styled'

const { t } = useI18n()
const {
  store,
  target,
  library,
  mediaKind,
  privateLists,
  loadingPublic,
  publicLists,
  collections,
  editsLeft,
  subOf,
  toggleFavorite,
  toggleLibrary,
  canToggle,
  togglePublic,
  createNew,
} = useListPicker()
</script>
