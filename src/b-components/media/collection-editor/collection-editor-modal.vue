<template>
  <Modal
    :open="store.isOpen"
    :width="600"
    :centered="true"
    :closable="!saving"
    :mask-closable="!saving"
    @cancel="close"
  >
    <template #title>{{ title }} <HelpLink topic="collections#create" /></template>
    <SC_ModalBody>
      <SC_Editor data-testid="collection-editor">
        <SC_Status v-if="loading">{{ t('collections.loading') }}</SC_Status>
        <template v-else>
          <template v-if="mode === 'create'">
            <SC_ChoiceBlock v-if="kindChoices.length > 1">
              <span id="list-kind-label" class="label">{{ t('lists.whatInside') }}</span>
              <SC_Choices role="radiogroup" aria-labelledby="list-kind-label">
                <SC_Choice
                  v-for="k in kindChoices"
                  :key="k"
                  type="button"
                  role="radio"
                  :aria-checked="kind === k"
                  :class="{ active: kind === k }"
                  :data-testid="`list-kind-${k}`"
                  @click="setKind(k)"
                >
                  <span class="icon"><component :is="KIND_ICONS[k]" /></span>
                  <span class="title">{{ t(`lists.kind.${k}`) }}</span>
                  <span class="hint">{{ t(`lists.kindHint.${k}`) }}</span>
                </SC_Choice>
              </SC_Choices>
            </SC_ChoiceBlock>
            <SC_ChoiceBlock v-if="!store.target?.lockVisibility">
              <span id="list-visibility-label" class="label">{{ t('lists.whoSees') }}</span>
              <SC_Choices role="radiogroup" aria-labelledby="list-visibility-label">
                <SC_Choice
                  v-for="v in VISIBILITIES"
                  :key="v"
                  type="button"
                  role="radio"
                  :aria-checked="visibility === v"
                  :class="{ active: visibility === v }"
                  :data-testid="`list-visibility-${v}`"
                  @click="visibility = v"
                >
                  <span class="icon">
                    <LockOutlined v-if="v === 'private'" />
                    <GlobalOutlined v-else />
                  </span>
                  <span class="title">{{ t(`lists.visibility.${v}`) }}</span>
                  <span class="hint">{{ t(`lists.visibilityHint.${v}`) }}</span>
                </SC_Choice>
              </SC_Choices>
            </SC_ChoiceBlock>
          </template>

          <SC_Field>
            <span class="label">{{ t('collections.editor.caption') }}</span>
            <input
              v-model="caption"
              :maxlength="COLLECTION_CAPTION_MAX"
              :placeholder="t(`collections.editor.captionPlaceholder.${kind}`)"
              data-testid="collection-caption"
            />
          </SC_Field>

          <template v-if="isPublic">
            <SC_Field>
              <span class="label">{{ t('collections.editor.description') }}</span>
              <textarea
                v-model="description"
                rows="3"
                :placeholder="t('collections.editor.descriptionPlaceholder')"
              />
              <span class="counter" :class="{ over: bytes > COLLECTION_MAX_PAYLOAD_BYTES }">
                {{ t('collections.editor.bytes', { n: bytes, max: COLLECTION_MAX_PAYLOAD_BYTES }) }}
              </span>
            </SC_Field>

            <SC_CoverRow>
              <SC_CoverPreview :class="{ square: kind === 'audio' }">
                <img v-if="coverShown" :src="coverShown" alt="" />
                <CollectionIcon v-else />
              </SC_CoverPreview>
              <div class="cover-text">
                <span class="label">{{ t('collections.editor.cover') }}</span>
                <span class="hint">
                  {{
                    customImage
                      ? t('collections.editor.coverCustom')
                      : t('collections.editor.coverAuto')
                  }}
                </span>
                <div class="cover-actions">
                  <Button size="small" :loading="uploading" @click="pickCover">
                    {{ t('collections.editor.coverUpload') }}
                  </Button>
                  <Button v-if="customImage" size="small" @click="customImage = ''">
                    {{ t('collections.editor.coverReset') }}
                  </Button>
                </div>
                <input ref="fileInput" type="file" accept="image/*" hidden @change="onCoverFile" />
              </div>
            </SC_CoverRow>
          </template>

          <SC_ItemsHead>
            <span class="label">{{ t(`collections.editor.items.${kind}`) }}</span>
            <span class="count" :class="{ over: ids.length > maxItems }">
              {{ ids.length }} / {{ maxItems }}
            </span>
          </SC_ItemsHead>
          <SC_Items ref="listRef">
            <SC_Item
              v-for="(id, index) in ids"
              :key="id"
              :class="{ dragging: dragIndex === index }"
            >
              <SC_Handle
                type="button"
                :aria-label="t('collections.editor.move', { n: index + 1 })"
                @pointerdown="onPointerDown($event, index)"
                @keydown="onHandleKey($event, index)"
              >
                <DragHandleIcon />
              </SC_Handle>
              <span class="num">{{ index + 1 }}</span>
              <span class="title" :class="{ gone: posts.get(id) === null }">
                {{ itemTitle(id) }}
              </span>
              <SC_Remove
                type="button"
                :aria-label="t('collections.editor.remove')"
                @click="removeAt(index)"
              >
                <CloseOutlined />
              </SC_Remove>
            </SC_Item>
          </SC_Items>
          <SC_Status v-if="!ids.length">{{ t(`lists.emptyItems.${kind}`) }}</SC_Status>

          <SC_ItemsHead>
            <span class="label">{{ t('lists.addFrom') }}</span>
            <SC_PickTabs v-if="pickSources.length > 1" role="tablist">
              <button
                v-for="src in pickSources"
                :key="src"
                type="button"
                role="tab"
                :aria-selected="pickSource === src"
                :class="{ active: pickSource === src }"
                :data-testid="`list-pick-${src}`"
                @click="pickSource = src"
              >
                {{
                  src === 'own' ? t(`collections.editor.addOwn.${kind}`) : t('library.favorites')
                }}
              </button>
            </SC_PickTabs>
            <span v-else class="count">{{ t('library.favorites') }}</span>
          </SC_ItemsHead>
          <SC_Picker data-testid="list-picker">
            <li v-for="post in pickPosts" :key="postId(post)">
              <SC_PickRow
                type="button"
                :class="{ on: ids.includes(postId(post)) }"
                :disabled="!ids.includes(postId(post)) && ids.length >= maxItems"
                @click="togglePick(post)"
              >
                <CheckOutlined v-if="ids.includes(postId(post))" />
                <PlusOutlined v-else />
                <span>{{ mediaTitle(post) || t('media.untitled') }}</span>
              </SC_PickRow>
            </li>
            <li v-if="pickHasMore && !pickLoading">
              <SC_PickRow type="button" class="more" @click="pickMore">
                {{ t('collections.editor.showMore') }}
              </SC_PickRow>
            </li>
          </SC_Picker>
          <SC_Status v-if="pickLoading">{{ t('collections.loading') }}</SC_Status>
          <SC_Status v-else-if="!pickPosts.length">{{ pickEmptyText }}</SC_Status>

          <SC_Note>{{ noteText }}</SC_Note>
          <SC_Error v-if="errorText" role="alert">{{ errorText }}</SC_Error>
        </template>
      </SC_Editor>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <Button :disabled="saving" @click="close">{{ t('collections.cancel') }}</Button>
        <Button
          type="primary"
          :loading="saving"
          :disabled="!canSave"
          data-testid="collection-save"
          @click="save"
        >
          {{ saveLabel }}
        </Button>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import Button from '@/components/button'
import {
  AudioPlaylistIcon,
  CheckOutlined,
  CloseOutlined,
  CollectionIcon,
  DragHandleIcon,
  GlobalOutlined,
  LockOutlined,
  PlusOutlined,
  VideoPlaylistIcon,
} from '@/components/icons'
import Modal, { SC_ModalActions, SC_ModalBody } from '@/components/modal'
import HelpLink from '@/b-components/help/help-link.vue'
import {
  SC_ChoiceBlock,
  SC_Choice,
  SC_Choices,
  SC_CoverPreview,
  SC_CoverRow,
  SC_Editor,
  SC_Error,
  SC_Field,
  SC_Handle,
  SC_Item,
  SC_Items,
  SC_ItemsHead,
  SC_Note,
  SC_PickRow,
  SC_PickTabs,
  SC_Picker,
  SC_Remove,
  SC_Status,
} from './collection-editor-modal.styled'

import { useI18n } from 'vue-i18n'
import {
  COLLECTION_CAPTION_MAX,
  COLLECTION_MAX_PAYLOAD_BYTES,
  type CollectionKind,
} from '@/services/collections/collection-model'
import { mediaTitle, postId } from '@/services/media/media-post'
import {
  useCollectionEditor,
  VISIBILITIES,
} from '@/features/media/collections/use-collection-editor'
const KIND_ICONS: Record<CollectionKind, Component> = {
  video: VideoPlaylistIcon,
  audio: AudioPlaylistIcon,
  posts: CollectionIcon,
}

const { t } = useI18n()
const {
  store,
  title,
  loading,
  saving,
  mode,
  kindChoices,
  kind,
  setKind,
  visibility,
  isPublic,
  caption,
  description,
  bytes,
  coverShown,
  customImage,
  uploading,
  pickCover,
  onCoverFile,
  ids,
  maxItems,
  dragIndex,
  onPointerDown,
  onHandleKey,
  posts,
  itemTitle,
  removeAt,
  pickSources,
  pickSource,
  pickPosts,
  togglePick,
  pickHasMore,
  pickLoading,
  pickMore,
  pickEmptyText,
  noteText,
  errorText,
  close,
  saveLabel,
  save,
  canSave,
} = useCollectionEditor()
</script>
