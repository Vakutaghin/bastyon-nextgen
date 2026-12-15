<script setup lang="ts">
import { useChatSharing } from '@/features/messenger/room/use-chat-sharing'
import { MAX_CHATS } from '@/features/messenger/use-chat-picker'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Actions } from './styled'
const {
  t,
  shareStore,
  query,
  comment,
  selected,
  targets,
  full,
  blocked,
  emptyText,
  toggle,
  send,
  canNativeShare,
  fallbackFiles,
  shareTelegram,
  saveFile,
  copyLink,
  nativeShare,
} = useChatSharing()
</script>
<template>
  <OrbitDialog :open="true" :title="t('shareToChat.title')" @update:open="shareStore.close()">
    <SC_Actions data-testid="share-to-chat">
      <strong>{{ shareStore.target?.title || shareStore.target?.link }}</strong>
      <input
        v-model="query"
        type="search"
        :aria-label="t('shareToChat.search')"
        :placeholder="t('shareToChat.search')"
      />
      <div class="chats" role="group" :aria-label="t('shareToChat.chats')">
        <label v-for="chat in targets" :key="chat.id"
          ><input
            type="checkbox"
            :disabled="blocked(chat) || (full && !selected.has(chat.id))"
            :checked="selected.has(chat.id)"
            @change="toggle(chat.id)"
          />{{ chat.partner.name || chat.partner.id }}
          <small v-if="blocked(chat)">{{ t('shareToChat.openChat') }}</small></label
        >
        <p v-if="!targets.length" role="status">{{ emptyText }}</p>
      </div>
      <small v-if="full">{{ t('shareToChat.limit', { n: MAX_CHATS }) }}</small>
      <textarea
        v-model="comment"
        rows="2"
        :aria-label="t('shareToChat.comment')"
        :placeholder="t('shareToChat.comment')"
      />
      <div class="external">
        <OrbitButton v-if="shareStore.target?.link" variant="soft" @click="copyLink">{{
          t(shareStore.target.conversation ? 'messenger.copyText' : 'shareToChat.copy')
        }}</OrbitButton>
        <OrbitButton v-if="canNativeShare" variant="soft" @click="nativeShare">{{
          t('postCard.shareVia')
        }}</OrbitButton>
        <OrbitButton
          v-else-if="!fallbackFiles.length && shareStore.target?.link && !shareStore.target.secret"
          variant="soft"
          @click="shareTelegram"
          >Telegram</OrbitButton
        >
        <OrbitButton
          v-for="(entry, i) in fallbackFiles"
          :key="i"
          variant="soft"
          @click="saveFile(entry.file)"
          >{{ entry.file.name }}</OrbitButton
        >
      </div></SC_Actions
    >
    <template #actions>
      <OrbitButton data-testid="share-to-chat-send" :disabled="!selected.size" @click="send">{{
        selected.size > 1 ? t('shareToChat.sendMany', { n: selected.size }) : t('shareToChat.send')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
