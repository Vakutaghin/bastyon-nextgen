<template>
  <SC_SectionWork>
    <SC_SectionPage class="narrow" data-testid="my-collections">
      <SC_SectionHead>
        <SC_SectionTitle>
          <CollectionIcon /> {{ t('shelf.title') }} <HelpLink topic="collections" />
        </SC_SectionTitle>
        <SC_HeadEnd v-if="me">
          <Button type="primary" data-testid="shelf-create" @click="create">
            <template #icon><PlusOutlined /></template>
            {{ t('shelf.create') }}
          </Button>
        </SC_HeadEnd>
      </SC_SectionHead>
      <SC_Lead>{{ t('shelf.lead') }}</SC_Lead>

      <SC_Empty v-if="!me">
        <p>{{ t('shelf.signIn') }}</p>
        <Button type="primary" @click="modalStore.openAuthModal('login')">
          {{ t('shelf.signInButton') }}
        </Button>
      </SC_Empty>

      <template v-else>
        <SC_Builtins :aria-label="t('shelf.builtins')">
          <SC_BuiltinCard
            v-for="item in builtins"
            :key="item.id"
            :data-testid="`shelf-builtin-${item.id}`"
          >
            <router-link :to="item.to">
              <span class="icon"><component :is="icons[item.id]" /></span>
              <span class="name">{{ item.label }}</span>
              <span class="meta">
                <span>{{ item.count }}</span>
                <SC_Badge>
                  <DeviceCopyIcon v-if="item.id === 'downloads'" />
                  <LockOutlined v-else />
                  {{
                    item.id === 'downloads' ? t('shelf.onDevice') : t('lists.visibility.private')
                  }}
                </SC_Badge>
              </span>
            </router-link>
          </SC_BuiltinCard>
        </SC_Builtins>

        <SC_ListTitle>{{ t('shelf.mine') }}</SC_ListTitle>
        <SC_Toolbar>
          <SC_Filters>
            <SC_Chips role="group" :aria-label="t('lists.whatInside')">
              <SC_Chip
                v-for="option in KIND_FILTERS"
                :key="option"
                type="button"
                :class="{ active: kindFilter === option }"
                :aria-pressed="kindFilter === option"
                :data-testid="`shelf-filter-${option}`"
                @click="kindFilter = option"
              >
                {{ t(`shelf.kindFilters.${option}`) }}
                <SC_ChipCount>{{ kindTotals[option] }}</SC_ChipCount>
              </SC_Chip>
            </SC_Chips>
            <SC_Chips role="group" :aria-label="t('lists.whoSees')">
              <SC_Chip
                v-for="option in VISIBILITY_FILTERS"
                :key="option"
                type="button"
                :class="{ active: visibilityFilter === option }"
                :aria-pressed="visibilityFilter === option"
                :data-testid="`shelf-visibility-${option}`"
                @click="visibilityFilter = option"
              >
                <GlobalOutlined v-if="option === 'public'" />
                <LockOutlined v-else-if="option === 'private'" />
                {{ t(`shelf.visibilityFilters.${option}`) }}
                <SC_ChipCount>{{ visibilityTotals[option] }}</SC_ChipCount>
              </SC_Chip>
            </SC_Chips>
          </SC_Filters>
          <div v-if="rows.length > SEARCH_FROM" class="search">
            <Input
              v-model:value="search"
              allow-clear
              :placeholder="t('shelf.search')"
              :aria-label="t('shelf.search')"
            >
              <template #prefix><SearchOutlined /></template>
            </Input>
          </div>
        </SC_Toolbar>

        <SC_Rows v-if="shown.length" data-testid="shelf-list">
          <ShelfRowItem
            v-for="row in shown"
            :key="row.key"
            :row="row"
            :label="labelOf(row)"
            @action="(action) => onAction(row, action)"
          />
        </SC_Rows>
        <SC_GroupNote v-else-if="filtering">{{ t('shelf.nothingFound') }}</SC_GroupNote>
        <SC_GroupNote v-else-if="!publicReady">{{ t('collections.loading') }}</SC_GroupNote>
        <SC_GroupNote v-else data-testid="shelf-empty">{{ t('shelf.none') }}</SC_GroupNote>

        <SC_GroupNote v-if="publicStatus === 'error'" role="alert" class="after">
          {{ t('shelf.loadFailed') }}
          <Button type="link" size="small" @click="reload">{{ t('shelf.retry') }}</Button>
        </SC_GroupNote>
        <SC_Note v-else-if="!publicReady && shown.length">{{ t('shelf.publicLoading') }}</SC_Note>
      </template>
    </SC_SectionPage>

    <!-- Переименование личного списка. -->
    <Modal
      :open="!!renaming"
      :title="t('shelf.renameTitle')"
      :ok-text="t('library.save')"
      :cancel-text="t('library.cancel')"
      :ok-button-props="{ disabled: !nameDraft.trim() }"
      destroy-on-close
      @ok="saveName"
      @cancel="renaming = null"
    >
      <Input
        v-model:value="nameDraft"
        :maxlength="100"
        :placeholder="t('library.newPlaylistName')"
        :aria-label="t('library.newPlaylistName')"
        data-testid="shelf-name"
        autofocus
        @press-enter="saveName"
      />
    </Modal>
  </SC_SectionWork>
</template>

<script setup lang="ts">
// «Коллекции и плейлисты» — всё своё в одном месте. Сверху встроенные списки:
// «Избранное», «Смотреть позже», «Скачанное». Ниже — один список своих
// плейлистов и коллекций, у каждой строки два значка: что внутри (видео, аудио,
// публикации) и кто видит (все — в блокчейне, только я — в данных аккаунта).
// «Создать» — одно окно с этими двумя вопросами; в «⋯» строки — изменить,
// поделиться, сделать личным или публичным, удалить.

import Modal from '@/components/modal'
import Input from '@/components/input'
import Button from '@/components/button'
import {
  BookOutlined,
  CollectionIcon,
  DeviceCopyIcon,
  DownloadOutlined,
  GlobalOutlined,
  LockOutlined,
  PlusOutlined,
  SearchOutlined,
  WatchLaterIcon,
} from '@/components/icons'
import HelpLink from '@/b-components/help/help-link.vue'
import {
  SC_Chip,
  SC_Chips,
  SC_Empty,
  SC_Note,
  SC_SectionHead,
  SC_SectionPage,
  SC_SectionTitle,
  SC_SectionWork,
} from '../media-section/media-section.styled'
import ShelfRowItem from './shelf-row.vue'
import {
  SC_Badge,
  SC_BuiltinCard,
  SC_Builtins,
  SC_ChipCount,
  SC_Filters,
  SC_GroupNote,
  SC_HeadEnd,
  SC_Lead,
  SC_ListTitle,
  SC_Rows,
  SC_Toolbar,
} from './my-collections-page.styled'

import { useI18n } from 'vue-i18n'
import { useModalStore } from '@/stores/modal-store'
import { useCollectionShelf } from '@/features/media/collections/use-collection-shelf'
const icons = { favorites: BookOutlined, later: WatchLaterIcon, downloads: DownloadOutlined }
const { t } = useI18n()
const modalStore = useModalStore()
const {
  me,
  builtins,
  create,
  KIND_FILTERS,
  VISIBILITY_FILTERS,
  kindFilter,
  visibilityFilter,
  kindTotals,
  visibilityTotals,
  rows,
  SEARCH_FROM,
  search,
  shown,
  labelOf,
  onAction,
  filtering,
  publicReady,
  publicStatus,
  reload,
  renaming,
  nameDraft,
  saveName,
} = useCollectionShelf((options) => Modal.confirm(options))
</script>
