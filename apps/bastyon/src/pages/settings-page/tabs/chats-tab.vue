<template>
  <SC_SettingsSectionTitle
    >{{ t('settings.tabs.chats') }} <HelpLink topic="settings#chats"
  /></SC_SettingsSectionTitle>

  <SC_ArchiveLead v-if="!auth.isUserAuthenticated">{{ t('settings.chats.signIn') }}</SC_ArchiveLead>
  <template v-else>
    <!-- Что собеседники видят о вас: общее для всех устройств аккаунта. -->
    <SC_ArchiveHead>
      <SC_SystemTitle
        >{{ t('settings.chats.privacy') }} <HelpLink topic="chats#privacy"
      /></SC_SystemTitle>
      <SC_SystemHint>{{ t('settings.chats.privacyHint') }}</SC_SystemHint>
    </SC_ArchiveHead>
    <SC_SystemSection>
      <SC_SystemRow v-for="key in PRIVACY_KEYS" :key="key">
        <SC_SystemLabel>
          <SC_SystemTitle>{{ t(`settings.chats.privacy_${key}`) }}</SC_SystemTitle>
          <SC_SystemHint>{{ t(`settings.chats.privacy_${key}Hint`) }}</SC_SystemHint>
        </SC_SystemLabel>
        <Switch
          :checked="privacy.prefs[key]"
          :data-testid="`privacy-${key}`"
          :aria-label="t(`settings.chats.privacy_${key}`)"
          @change="(on: boolean) => void privacy.set(key, on === true)"
        />
      </SC_SystemRow>
      <!-- Приглашение в чат: окно «Принять / Отклонить» или сразу в чат. -->
      <SC_SystemRow>
        <SC_SystemLabel>
          <SC_SystemTitle
            >{{ t('settings.chats.acceptInvites') }} <HelpLink topic="chats#invites"
          /></SC_SystemTitle>
          <SC_SystemHint>{{ t('settings.chats.acceptInvitesHint') }}</SC_SystemHint>
        </SC_SystemLabel>
        <Switch
          :checked="privacy.prefs.acceptInvites"
          data-testid="privacy-acceptInvites"
          :aria-label="t('settings.chats.acceptInvites')"
          @change="(on: boolean) => void privacy.set('acceptInvites', on === true)"
        />
      </SC_SystemRow>
    </SC_SystemSection>

    <ChatsScreenSection />

    <SC_SystemSection>
      <SC_SystemRow>
        <SC_SystemLabel>
          <SC_SystemTitle
            >{{ t('settings.chats.archive') }} <HelpLink topic="chat-archive"
          /></SC_SystemTitle>
          <SC_SystemHint>{{ t('settings.chats.archiveHint') }}</SC_SystemHint>
        </SC_SystemLabel>
        <Switch
          :checked="archive.prefs.enabled"
          :aria-label="t('settings.chats.archive')"
          :disabled="!archive.ready"
          data-testid="archive-enabled"
          @change="onEnabled"
        />
      </SC_SystemRow>

      <SC_SystemRow v-if="archive.prefs.enabled">
        <SC_SystemLabel>
          <SC_SystemTitle>{{ t('settings.chats.mode') }}</SC_SystemTitle>
          <SC_SystemHint>
            {{
              archive.prefs.mode === 'all'
                ? t('settings.chats.modeAllHint')
                : t('settings.chats.modeSelectedHint')
            }}
          </SC_SystemHint>
        </SC_SystemLabel>
        <SC_ScaleRow role="radiogroup" :aria-label="t('settings.chats.mode')">
          <SC_ScaleButton
            v-for="mode in MODES"
            :key="mode"
            :active="archive.prefs.mode === mode"
            type="button"
            role="radio"
            :aria-checked="archive.prefs.mode === mode"
            :data-testid="`archive-mode-${mode}`"
            @click="archive.setMode(mode)"
          >
            {{ mode === 'all' ? t('settings.chats.modeAll') : t('settings.chats.modeSelected') }}
          </SC_ScaleButton>
        </SC_ScaleRow>
      </SC_SystemRow>
    </SC_SystemSection>

    <SC_ArchiveHead>
      <SC_SystemTitle>{{ t('settings.chats.list') }}</SC_SystemTitle>
      <SC_SystemHint data-testid="archive-total">
        {{
          totalMessages
            ? t('settings.chats.total', { n: totalMessages, chats: savedChats }, totalMessages)
            : t('settings.chats.totalNone')
        }}
      </SC_SystemHint>
    </SC_ArchiveHead>

    <SC_ArchiveSearch
      v-if="rows.length > SEARCH_FROM"
      v-model="query"
      type="search"
      :placeholder="t('settings.chats.search')"
      :aria-label="t('settings.chats.search')"
    />

    <SC_ArchiveLead v-if="!archive.ready">{{ t('settings.chats.loading') }}</SC_ArchiveLead>
    <SC_ArchiveLead v-else-if="!rows.length">{{ t('settings.chats.noChats') }}</SC_ArchiveLead>

    <SC_ArchiveList v-else>
      <SC_ArchiveRow v-for="row in shownRows" :key="row.id" data-testid="archive-chat">
        <Avatar
          :src="row.avatar"
          :alt="row.name"
          :fallback-text="row.name"
          :size="36"
          shape="circle"
        />
        <SC_ArchiveInfo>
          <SC_ArchiveName>{{ row.name }}</SC_ArchiveName>
          <SC_ArchiveMeta>{{ rowMeta(row) }}</SC_ArchiveMeta>
        </SC_ArchiveInfo>
        <Switch
          v-if="row.joined"
          size="small"
          :checked="row.saving"
          :aria-label="t('settings.chats.saveChat', { name: row.name })"
          data-testid="archive-chat-switch"
          @change="(on: boolean) => archive.setChat(row.id, Boolean(on))"
        />
        <SC_ArchiveDelete
          v-if="row.count"
          type="button"
          :title="t('settings.chats.deleteCopy')"
          :aria-label="t('settings.chats.deleteCopyOf', { name: row.name })"
          data-testid="archive-chat-delete"
          @click="onDeleteChat(row)"
        >
          <DeleteOutlined />
        </SC_ArchiveDelete>
      </SC_ArchiveRow>
    </SC_ArchiveList>

    <SC_ArchiveFooter v-if="totalMessages">
      <SC_DangerButton type="button" data-testid="archive-delete-all" @click="onDeleteAll">
        {{ t('settings.chats.deleteAll') }}
      </SC_DangerButton>
    </SC_ArchiveFooter>
  </template>
</template>

<script setup lang="ts">
// Переписка на устройстве: сервер чатов стирает сообщения через три месяца,
// здесь включают сохранение — для всех чатов или выбранных — и стирают копии.

import Modal from '@/components/modal'
import Switch from '@/components/switch'
import Avatar from '@/components/avatar/avatar.vue'
import { DeleteOutlined } from '@/components/icons'
import { SC_SettingsSectionTitle } from '../settings-page-main.styled'
import ChatsScreenSection from './chats-screen-section.vue'
import {
  SC_DangerButton,
  SC_ScaleButton,
  SC_ScaleRow,
  SC_SystemHint,
  SC_SystemLabel,
  SC_SystemRow,
  SC_SystemSection,
  SC_SystemTitle,
} from './system-tab.styled'
import {
  SC_ArchiveDelete,
  SC_ArchiveFooter,
  SC_ArchiveHead,
  SC_ArchiveInfo,
  SC_ArchiveLead,
  SC_ArchiveList,
  SC_ArchiveMeta,
  SC_ArchiveName,
  SC_ArchiveRow,
  SC_ArchiveSearch,
} from './chats-tab.styled'
import HelpLink from '@/b-components/help/help-link.vue'

import { useChatSettings } from '@/features/messenger/room/use-chat-settings'

const {
  t,
  auth,
  archive,
  privacy,
  query,
  rows,
  shownRows,
  totalMessages,
  savedChats,
  rowMeta,
  onEnabled,
  onDeleteChat,
  onDeleteAll,
  MODES,
  PRIVACY_KEYS,
  SEARCH_FROM,
} = useChatSettings((options) => Modal.confirm(options))
</script>
