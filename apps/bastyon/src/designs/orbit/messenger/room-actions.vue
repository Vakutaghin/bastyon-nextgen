<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Share2, Reply, Copy, Trash2, X, CheckCheck, Pencil, Link2 } from '@lucide/vue'
import { QUICK_REACTION_EMOJIS } from '@/features/messenger/store/consts'
import { canReplyTo } from '@/features/messenger/lib/message-selection'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import type { useRoomActions } from './use-room-actions'
import { SC_Tools } from './tools.styled'
const props = defineProps<{ actions: ReturnType<typeof useRoomActions>; allowed: boolean }>()
const { t } = useI18n()
const {
  selection,
  selected,
  share,
  preparing,
  localMesh,
  canRemove,
  canReact,
  editable,
  respond,
  reply,
  replyId,
  menu,
  current,
  link,
  snippet,
  edit,
  editing,
  editText,
  save,
  saving,
  react,
  copy,
  select,
  requestDelete,
  reason,
  remove,
  pending,
  removing,
  deleting,
  author,
  body,
} = props.actions
</script>
<template>
  <SC_Tools v-if="selection.active" data-testid="selection-bar">
    <OrbitButton
      variant="ghost"
      :icon-label="t('messenger.selection.cancel')"
      @click="selection.clear"
      ><X :size="18"
    /></OrbitButton>
    <span class="grow">{{
      t('messenger.selection.count', { n: selection.count }, selection.count)
    }}</span>
    <OrbitButton
      v-if="allowed && selected.length === 1 && selected[0] && canReplyTo(selected[0])"
      variant="ghost"
      :icon-label="t('messenger.reply')"
      @click="respond(selected[0])"
      ><Reply :size="18"
    /></OrbitButton>
    <OrbitButton variant="ghost" :icon-label="t('messenger.selection.copy')" @click="copy(selected)"
      ><Copy :size="18"
    /></OrbitButton>
    <OrbitButton
      variant="ghost"
      :busy="preparing"
      data-testid="selection-share"
      :icon-label="t('postCard.shareVia')"
      @click="share(selected)"
      ><Share2 :size="18"
    /></OrbitButton>
    <OrbitButton
      v-if="canRemove(selected)"
      variant="ghost"
      :icon-label="t(localMesh(selected) ? 'mesh.removeLocal' : 'messenger.deleteMessage')"
      @click="requestDelete(selected)"
      ><Trash2 :size="18"
    /></OrbitButton>
  </SC_Tools>
  <SC_Tools v-else-if="reply">
    <Reply :size="18" /><span class="grow"
      ><strong>{{ author(reply) }}</strong> {{ body(reply) }}</span
    >
    <OrbitButton variant="ghost" :icon-label="t('messenger.cancel')" @click="replyId = ''"
      ><X :size="18"
    /></OrbitButton>
  </SC_Tools>
  <OrbitDialog v-model:open="menu" :title="t('messenger.menuLabel')">
    <SC_Tools v-if="current" class="stack">
      <div class="summary">{{ body(current) }}</div>
      <div v-if="canReact(current)" class="reactions">
        <button
          v-for="key in QUICK_REACTION_EMOJIS"
          :key="key"
          type="button"
          :disabled="current.reactions?.some((r) => r.key === key && r.my)"
          @click="react(current, key)"
        >
          {{ key }}
        </button>
      </div>
      <OrbitButton v-if="allowed && canReplyTo(current)" variant="soft" @click="respond(current)"
        ><Reply :size="17" />{{ t('messenger.reply') }}</OrbitButton
      >
      <OrbitButton v-if="editable(current)" variant="ghost" @click="edit(current)"
        ><Pencil :size="17" />{{ t('comments.edit') }}</OrbitButton
      >
      <OrbitButton v-if="snippet" variant="ghost" @click="copy([current], snippet)"
        ><Copy :size="17" />{{ t('messenger.copySelection') }}</OrbitButton
      >
      <OrbitButton variant="ghost" @click="copy([current])"
        ><Copy :size="17" />{{ t('messenger.selection.copy') }}</OrbitButton
      >
      <OrbitButton v-if="link" variant="ghost" @click="copy([current], link)"
        ><Link2 :size="17" />{{ t('messenger.copyLink') }}</OrbitButton
      >
      <OrbitButton
        variant="ghost"
        :busy="preparing"
        data-testid="message-share"
        @click="share([current])"
        ><Share2 :size="17" />{{ t('postCard.shareVia') }}</OrbitButton
      >
      <OrbitButton variant="ghost" @click="select(current)"
        ><CheckCheck :size="17" />{{ t('messenger.select') }}</OrbitButton
      >
      <OrbitButton v-if="canRemove([current])" variant="ghost" @click="requestDelete([current])"
        ><Trash2 :size="17" />{{
          t(localMesh([current]) ? 'mesh.removeLocal' : 'messenger.deleteMessage')
        }}</OrbitButton
      >
    </SC_Tools>
  </OrbitDialog>
  <OrbitDialog
    :open="!!editing"
    :persistent="saving"
    :title="t('comments.edit')"
    @update:open="editing = ''"
  >
    <SC_Tools>
      <textarea v-model="editText" rows="4" :aria-label="t('comments.edit')" :disabled="saving" />
    </SC_Tools>
    <template #actions
      ><OrbitButton :disabled="!editText.trim()" :busy="saving" @click="save">{{
        t('comments.save')
      }}</OrbitButton></template
    >
  </OrbitDialog>
  <OrbitDialog
    :open="!!pending.length"
    :persistent="removing"
    :title="
      pending.length > 1
        ? t('messenger.selection.deleteTitle', { n: pending.length }, pending.length)
        : t('messenger.deleteConfirmTitle')
    "
    @update:open="deleting = []"
  >
    {{ reason }}
    <template #actions>
      <OrbitButton variant="ghost" :disabled="removing" @click="deleting = []">{{
        t('messenger.cancel')
      }}</OrbitButton>
      <OrbitButton variant="danger" :busy="removing" @click="remove">{{
        t(localMesh(pending) ? 'mesh.removeLocal' : 'messenger.deleteMessage')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
