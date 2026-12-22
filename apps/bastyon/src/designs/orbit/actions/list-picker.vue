<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus } from '@lucide/vue'
import { WATCH_LATER } from '@/services/media-library/media-library-doc'
import { useListPicker, EDIT_LIMIT } from '@/features/posts/card/use-list-picker'
import {
  COLLECTION_CAPTION_MAX,
  type CollectionKind,
} from '@/services/collections/collection-model'
import { userErrorText } from '@/helpers/common/user-error'
import { appToast } from '@/services/toast/app-toast'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Actions } from './styled'
const { t, locale } = useI18n()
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
  kinds,
  changing,
  openEditor,
} = useListPicker()
const id = computed(() => target.value?.postId || '')
const create = ref(false)
const caption = ref('')
const kind = ref<CollectionKind>(mediaKind.value ?? 'posts')
const shared = ref(false)
const sending = ref(false)
const error = ref('')
const owner = collections.owner
const failed = computed(() => !!owner && collections.statusOf(owner) === 'error')
async function save() {
  if (
    !caption.value.trim() ||
    !id.value ||
    sending.value ||
    changing.value ||
    !owner ||
    owner !== collections.owner ||
    !kinds.value.includes(kind.value)
  )
    return
  sending.value = true
  error.value = ''
  try {
    if (shared.value) {
      await collections.create({
        kind: kind.value,
        caption: caption.value.trim(),
        description: '',
        image: '',
        lang: locale.value,
        contentIds: [id.value],
      })
      if (owner !== collections.owner) return
      appToast.success({ message: t('collections.created') })
    } else if (!library.createPlaylist(kind.value, caption.value.trim(), [id.value])) {
      error.value = t('library.tooManyPlaylists')
      return
    }
    create.value = false
    caption.value = ''
    shared.value = false
  } catch (e) {
    error.value = userErrorText(e, t('collections.sendFailed'))
  } finally {
    sending.value = false
  }
}
</script>
<template>
  <OrbitDialog
    :open="true"
    :persistent="sending || changing"
    :title="t(create ? 'lists.newList' : 'collections.addToEllipsis')"
    @update:open="store.close()"
  >
    <template #context><TopicLink topic="collections#add" /></template>
    <SC_Actions v-if="target">
      <strong>{{ target.title }}</strong>
      <template v-if="create">
        <input
          type="text"
          v-model="caption"
          :aria-label="t('collections.editor.caption')"
          :placeholder="t('collections.editor.captionPlaceholder.' + kind)"
          :maxlength="COLLECTION_CAPTION_MAX"
          :disabled="sending"
        />
        <select
          v-if="kinds.length > 1"
          v-model="kind"
          :aria-label="t('collections.addToEllipsis')"
          :disabled="sending"
        >
          <option v-for="item in kinds" :key="item" :value="item">
            {{ t('collections.kinds.' + item) }}
          </option>
        </select>
        <label
          ><input type="checkbox" v-model="shared" :disabled="sending" />{{
            t('lists.visibility.public')
          }}</label
        >
        <small>{{
          t(shared ? 'collections.editor.createNote' : 'lists.visibility.private')
        }}</small>
        <OrbitButton
          variant="soft"
          :disabled="sending"
          @click="openEditor(kind, caption, shared)"
          >{{ t('videoStudio.expand') }}</OrbitButton
        >
        <p v-if="error" role="alert">{{ error }}</p>
      </template>
      <template v-else>
        <small>{{ t('lists.visibility.private') }}</small>
        <label
          ><input type="checkbox" :checked="library.isFavorite(id)" @change="toggleFavorite" />{{
            t('library.favorites')
          }}</label
        >
        <label v-if="mediaKind === 'video'"
          ><input
            type="checkbox"
            :checked="library.has(WATCH_LATER, id)"
            @change="toggleLibrary(WATCH_LATER)"
          />{{ t('library.watchLater') }}</label
        >
        <label v-for="item in privateLists" :key="item"
          ><input
            type="checkbox"
            :checked="library.has(item, id)"
            @change="toggleLibrary(item)"
          />{{ library.nameOf(item) || t('library.untitledPlaylist')
          }}<small>{{
            subOf(library.kindOf(item) ?? 'posts', library.ids(item).length)
          }}</small></label
        >
        <strong>{{ t('lists.visibility.public') }}</strong>
        <small>{{ t('collections.publicHint') }}</small>
        <p v-if="loadingPublic">{{ t('collections.loading') }}</p>
        <OrbitButton
          v-else-if="failed && owner"
          variant="soft"
          @click="collections.loadAuthor(owner, true)"
          >{{ t('postCard.retry') }}</OrbitButton
        >
        <p v-else-if="!publicLists.length">{{ t('lists.noPublic') }}</p>
        <OrbitButton
          v-for="c in publicLists"
          :key="c.txid"
          :variant="c.contentIds.includes(id) ? 'soft' : 'ghost'"
          :aria-pressed="c.contentIds.includes(id)"
          :disabled="!canToggle(c)"
          @click="togglePublic(c)"
        >
          <span
            >{{ c.caption || t('media.untitled') }} - {{ subOf(c.kind, c.contentIds.length) }}</span
          >
          <small v-if="c.queued || collections.busy(c.txid)">{{
            t('collections.waitingBlock')
          }}</small
          ><small v-else-if="editsLeft[c.txid] !== undefined">{{
            t('collections.editsLeft', { n: editsLeft[c.txid], max: EDIT_LIMIT })
          }}</small>
        </OrbitButton>
      </template>
    </SC_Actions>
    <template #actions>
      <template v-if="create">
        <OrbitButton variant="ghost" :disabled="sending" @click="create = false">{{
          t('collections.cancel')
        }}</OrbitButton>
        <OrbitButton :busy="sending" :disabled="!caption.trim()" @click="save">{{
          t('collections.editor.create')
        }}</OrbitButton>
      </template>
      <OrbitButton v-else :disabled="changing" @click="create = true"
        ><Plus :size="18" />{{ t('lists.newList') }}</OrbitButton
      >
    </template>
  </OrbitDialog>
</template>
