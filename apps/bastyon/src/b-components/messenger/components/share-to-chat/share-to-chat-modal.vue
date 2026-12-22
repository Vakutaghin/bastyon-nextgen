<template>
  <Modal
    :open="shareStore.isOpen"
    :width="440"
    :centered="true"
    :title="t('shareToChat.title')"
    :footer="null"
    @cancel="close"
  >
    <SC_ShareBody data-testid="share-to-chat">
      <SC_SharePreview v-if="shareStore.target" :title="shareStore.target.link">
        <LinkIcon />
        <span>{{ shareStore.target.title || shareStore.target.link }}</span>
      </SC_SharePreview>

      <SC_ShareSearch
        v-model="query"
        type="search"
        :placeholder="t('shareToChat.search')"
        :aria-label="t('shareToChat.search')"
        data-testid="share-to-chat-search"
      />

      <SC_ShareList role="listbox" :aria-label="t('shareToChat.chats')" aria-multiselectable="true">
        <SC_ShareRow
          v-for="dialog in targets"
          :key="dialog.id"
          role="option"
          :aria-selected="selected.has(dialog.id)"
          :class="{ on: selected.has(dialog.id) }"
          :disabled="blocked(dialog) || (!selected.has(dialog.id) && full)"
          :title="blocked(dialog) ? t('shareToChat.openChatSecret') : undefined"
          type="button"
          data-testid="share-to-chat-row"
          @click="toggle(dialog.id)"
        >
          <GroupAvatar
            v-if="dialog.group"
            :src="dialog.partner.avatar"
            :name="dialog.partner.name"
            :member-ids="dialog.group.previewIds"
            :size="40"
          />
          <Avatar
            v-else
            :src="dialog.partner.avatar"
            :alt="dialog.partner.name || dialog.partner.id"
            :fallback-text="dialog.partner.name || dialog.partner.id"
            :size="40"
            shape="circle"
          />
          <SC_ShareName data-testid="share-to-chat-name">
            {{ dialog.partner.name || dialog.partner.id }}
            <SC_ShareNote v-if="blocked(dialog)">{{ t('shareToChat.openChat') }}</SC_ShareNote>
          </SC_ShareName>
          <SC_ShareCheck :class="{ on: selected.has(dialog.id) }" aria-hidden="true">
            <CheckOutlined v-if="selected.has(dialog.id)" />
          </SC_ShareCheck>
        </SC_ShareRow>

        <SC_ShareEmpty v-if="!targets.length">
          {{ emptyText }}
        </SC_ShareEmpty>
      </SC_ShareList>

      <SC_ShareComment
        v-model="comment"
        rows="2"
        :placeholder="t('shareToChat.comment')"
        :aria-label="t('shareToChat.comment')"
        data-testid="share-to-chat-comment"
      />

      <SC_ShareHint v-if="full">{{ t('shareToChat.limit', { n: MAX_CHATS }) }}</SC_ShareHint>

      <SC_ShareFooter>
        <!-- Не в чат — ссылкой: как в меню «Поделиться» у Telegram. -->
        <SC_ShareExtra>
          <Button
            v-if="shareStore.target?.link"
            type="text"
            size="small"
            data-testid="share-to-chat-copy"
            @click="copyLink"
          >
            <template #icon><CopyOutlined /></template>
            {{ t(shareStore.target?.conversation ? 'messenger.copyText' : 'shareToChat.copy') }}
          </Button>
          <Button
            v-if="
              !canNativeShare &&
              !fallbackFiles.length &&
              shareStore.target?.link &&
              !shareStore.target.secret
            "
            size="small"
            @click="shareTelegram"
            >Telegram</Button
          >
          <Button
            v-for="(attachment, i) in fallbackFiles"
            :key="i"
            size="small"
            @click="saveFile(attachment.file)"
          >
            <DownloadOutlined /> {{ attachment.file.name }}
          </Button>
          <Button v-if="canNativeShare" type="text" size="small" @click="nativeShare">
            <template #icon><ShareAltOutlined /></template>
            {{ t('postCard.shareVia') }}
          </Button>
        </SC_ShareExtra>
        <Button
          type="primary"
          :disabled="!selected.size"
          data-testid="share-to-chat-send"
          @click="send"
        >
          {{
            selected.size > 1
              ? t('shareToChat.sendMany', { n: selected.size })
              : t('shareToChat.send')
          }}
        </Button>
      </SC_ShareFooter>
    </SC_ShareBody>
  </Modal>
</template>

<script setup lang="ts">
// «Поделиться → Отправить в чат»: выбрать до MAX_CHATS чатов, добавить подпись,
// отправить. Каждому чату — одно сообщение: подпись и ссылка (lib/share-to-chat).
// Не в чат — «Скопировать ссылку» и системное «Поделиться через…».

import {
  DownloadOutlined,
  CheckOutlined,
  CopyOutlined,
  LinkIcon,
  ShareAltOutlined,
} from '@/components/icons'
import Modal from '@/components/modal'
import Button from '@/components/button/button.vue'
import Avatar from '@/components/avatar/avatar.vue'
import { useCloseOnBack } from '@/composables/use-back-button'
import GroupAvatar from '../group-avatar/group-avatar.vue'
import {
  SC_ShareBody,
  SC_ShareCheck,
  SC_ShareComment,
  SC_ShareEmpty,
  SC_ShareExtra,
  SC_ShareFooter,
  SC_ShareHint,
  SC_ShareList,
  SC_ShareName,
  SC_ShareNote,
  SC_SharePreview,
  SC_ShareRow,
  SC_ShareSearch,
} from './styled'

import { computed } from 'vue'
import { MAX_CHATS } from '@/features/messenger/use-chat-picker'
import { useChatSharing } from '@/features/messenger/room/use-chat-sharing'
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
function close(): void {
  shareStore.close()
}

useCloseOnBack(
  computed(() => shareStore.isOpen),
  close
)
</script>
