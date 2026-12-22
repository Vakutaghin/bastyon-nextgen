<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import {
  COLLECTION_CAPTION_MAX,
  COLLECTION_MAX_PAYLOAD_BYTES,
} from '@/services/collections/collection-model'
import { mediaTitle, postId } from '@/services/media/media-post'
import {
  useCollectionEditor,
  VISIBILITIES,
} from '@/features/media/collections/use-collection-editor'
import { Check, Plus, Globe, Lock, GripVertical, X, ImagePlus } from '@lucide/vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { kindIcons } from './icons'
import { SC_Editor } from './editor.styled'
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
<template>
  <OrbitDialog
    :open="true"
    :persistent="saving"
    :title="title"
    placement="editor"
    @update:open="close"
  >
    <SC_Editor data-testid="collection-editor" :inert="saving">
      <small v-if="loading" role="status">{{ t('collections.loading') }}</small>
      <template v-else>
        <template v-if="mode === 'create'">
          <template v-if="kindChoices.length > 1">
            <strong>{{ t('lists.whatInside') }}</strong>
            <div class="choices" role="radiogroup" :aria-label="t('lists.whatInside')">
              <button
                type="button"
                v-for="k in kindChoices"
                :key="k"
                role="radio"
                :aria-checked="k === kind"
                :data-testid="'list-kind-' + k"
                @click="setKind(k)"
              >
                <component :is="kindIcons[k]" :size="18" />{{ t('lists.kind.' + k) }}
              </button>
            </div>
            <small>{{ t('lists.kindHint.' + kind) }}</small>
          </template>
          <template v-if="!store.target?.lockVisibility">
            <strong>{{ t('lists.whoSees') }}</strong>
            <div class="choices" role="radiogroup" :aria-label="t('lists.whoSees')">
              <button
                v-for="v in VISIBILITIES"
                :key="v"
                type="button"
                role="radio"
                :aria-checked="v === visibility"
                :data-testid="'list-visibility-' + v"
                @click="visibility = v"
              >
                <component :is="v === 'private' ? Lock : Globe" :size="18" />{{
                  t('lists.visibility.' + v)
                }}
              </button>
            </div>
            <small>{{ t('lists.visibilityHint.' + visibility) }}</small>
          </template>
        </template>
        <OrbitField
          v-model="caption"
          :label="t('collections.editor.caption')"
          :maxlength="COLLECTION_CAPTION_MAX"
          :placeholder="t('collections.editor.captionPlaceholder.' + kind)"
          data-testid="collection-caption"
        />
        <template v-if="isPublic">
          <label
            >{{ t('collections.editor.description') }}
            <textarea
              v-model="description"
              rows="3"
              :placeholder="t('collections.editor.descriptionPlaceholder')"
            />
          </label>
          <small :class="{ over: bytes > COLLECTION_MAX_PAYLOAD_BYTES }">{{
            t('collections.editor.bytes', { n: bytes, max: COLLECTION_MAX_PAYLOAD_BYTES })
          }}</small>
          <div class="art">
            <img v-if="coverShown" :src="coverShown" referrerpolicy="no-referrer" alt="" />
            <ImagePlus v-else :size="24" />
            <strong>{{ t('collections.editor.cover') }}</strong>
            <small>{{
              t(customImage ? 'collections.editor.coverCustom' : 'collections.editor.coverAuto')
            }}</small>
            <OrbitButton variant="soft" :busy="uploading" @click="pickCover">{{
              t('collections.editor.coverUpload')
            }}</OrbitButton>
            <OrbitButton
              v-if="customImage"
              variant="ghost"
              :disabled="uploading"
              @click="customImage = ''"
              >{{ t('collections.editor.coverReset') }}</OrbitButton
            >
            <input ref="fileInput" type="file" accept="image/*" hidden @change="onCoverFile" />
          </div>
        </template>
        <strong
          >{{ t('collections.editor.items.' + kind) }}
          <small :class="{ over: ids.length > maxItems }"
            >{{ ids.length }} / {{ maxItems }}</small
          ></strong
        >
        <ol v-if="ids.length" ref="listRef" data-testid="selected-items">
          <li v-for="(id, index) in ids" :key="id" :class="{ dragging: index === dragIndex }">
            <button
              type="button"
              class="handle"
              :aria-label="t('collections.editor.move', { n: index + 1 })"
              @pointerdown="onPointerDown($event, index)"
              @keydown="onHandleKey($event, index)"
            >
              <GripVertical :size="18" />
            </button>
            <small>{{ index + 1 }}</small
            ><span :class="{ over: posts.get(id) === null }">{{ itemTitle(id) }}</span>
            <OrbitButton
              variant="ghost"
              :icon-label="t('collections.editor.remove')"
              @click="removeAt(index)"
              ><X :size="18"
            /></OrbitButton>
          </li>
        </ol>
        <small v-else>{{ t('lists.emptyItems.' + kind) }}</small>
        <strong>{{ t('lists.addFrom') }}</strong>
        <div v-if="pickSources.length > 1" class="choices">
          <button
            v-for="src in pickSources"
            :key="src"
            type="button"
            :aria-pressed="pickSource === src"
            :data-testid="'list-pick-' + src"
            @click="pickSource = src"
          >
            {{ src === 'own' ? t('collections.editor.addOwn.' + kind) : t('library.favorites') }}
          </button>
        </div>
        <small v-else>{{ t('library.favorites') }}</small>
        <div data-testid="list-picker" class="picker">
          <button
            type="button"
            v-for="post in pickPosts"
            :key="postId(post)"
            :aria-pressed="ids.includes(postId(post))"
            :disabled="!ids.includes(postId(post)) && ids.length >= maxItems"
            @click="togglePick(post)"
          >
            <component :is="ids.includes(postId(post)) ? Check : Plus" :size="18" />{{
              mediaTitle(post) || t('media.untitled')
            }}
          </button>
          <OrbitButton v-if="pickHasMore && !pickLoading" variant="ghost" @click="pickMore">{{
            t('collections.editor.showMore')
          }}</OrbitButton>
        </div>
        <small v-if="pickLoading" role="status">{{ t('collections.loading') }}</small>
        <small v-else-if="!pickPosts.length">{{ pickEmptyText }}</small>
        <small
          >{{ noteText }}
          <TopicLink topic="collections#create">{{ t('sidebarData.tabs.help') }}</TopicLink></small
        >
        <span v-if="errorText" role="alert">{{ errorText }}</span>
      </template>
    </SC_Editor>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="saving" @click="close">{{
        t('collections.cancel')
      }}</OrbitButton>
      <OrbitButton
        :busy="saving"
        :disabled="!canSave"
        data-testid="collection-save"
        @click="save"
        >{{ saveLabel }}</OrbitButton
      >
    </template>
  </OrbitDialog>
</template>
