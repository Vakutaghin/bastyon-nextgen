<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { ref, shallowRef } from 'vue'
import { Trash2 } from '@lucide/vue'
import { useChatSettings } from '@/features/messenger/room/use-chat-settings'
import type { DialogOptions } from '@/services/dialog-types'

import OrbitButton from '../controls/orbit-button.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
import AccountSummary from '../controls/account-summary.vue'
import Confirmation from '../actions/confirmation.vue'
import ChatRules from './chat-rules.vue'
import { SC_Settings } from './settings.styled'

const props = defineProps<{ initial: string }>()
const tab = ref(['screen', 'archive'].includes(props.initial) ? props.initial : 'privacy')
const question = shallowRef<DialogOptions>()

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
} = useChatSettings((options) => {
  question.value = options
})
// Второе подтверждение заменяет первое, поэтому закрываем только свой вопрос.
function onDismiss(current: DialogOptions) {
  return () => {
    if (question.value === current) question.value = undefined
  }
}
</script>
<template>
  <SC_Settings v-if="auth.isUserAuthenticated" :data-settings-section="tab">
    <div class="options">
      <OrbitButton
        v-for="id in ['privacy', 'screen', 'archive']"
        :key="id"
        :data-testid="'settings-' + id"
        :aria-pressed="tab === id"
        :variant="tab === id ? 'soft' : 'ghost'"
        @click="tab = id"
        >{{ t('settings.chats.' + id) }}</OrbitButton
      >
      <TopicLink v-if="tab === 'privacy'" topic="chats#privacy" />
      <TopicLink v-else-if="tab === 'screen'" topic="chats#screen" />
      <TopicLink v-else topic="chat-archive" />
    </div>
    <template v-if="tab === 'privacy'">
      <p>{{ t('settings.chats.privacyHint') }}</p>
      <OrbitSwitch
        v-for="key in PRIVACY_KEYS"
        :key="key"
        :label="t(`settings.chats.privacy_${key}`)"
        :description="t(`settings.chats.privacy_${key}Hint`)"
        :data-testid="'privacy-' + key"
        :model-value="privacy.prefs[key]"
        @update:model-value="privacy.set(key, $event)"
      />
      <OrbitSwitch
        :label="t('settings.chats.acceptInvites')"
        :description="t('settings.chats.acceptInvitesHint')"
        data-testid="privacy-acceptInvites"
        :model-value="privacy.prefs.acceptInvites"
        @update:model-value="privacy.set('acceptInvites', $event)"
      />
    </template>
    <ChatRules v-else-if="tab === 'screen'" />
    <template v-else>
      <OrbitSwitch
        :label="t('settings.chats.archive')"
        :description="t('settings.chats.archiveHint')"
        data-testid="archive-enabled"
        :disabled="!archive.ready"
        :model-value="archive.prefs.enabled"
        @update:model-value="onEnabled"
      />
      <template v-if="archive.prefs.enabled">
        <div class="options" role="group" :aria-label="t('settings.chats.mode')">
          <OrbitButton
            v-for="mode in MODES"
            :key="mode"
            :variant="archive.prefs.mode === mode ? 'soft' : 'ghost'"
            :aria-pressed="archive.prefs.mode === mode"
            :data-testid="'archive-mode-' + mode"
            @click="archive.setMode(mode)"
            >{{
              t(mode === 'all' ? 'settings.chats.modeAll' : 'settings.chats.modeSelected')
            }}</OrbitButton
          >
        </div>
        <p>
          {{
            t(
              archive.prefs.mode === 'all'
                ? 'settings.chats.modeAllHint'
                : 'settings.chats.modeSelectedHint'
            )
          }}
        </p>
      </template>
      <h3>{{ t('settings.chats.list') }}</h3>
      <p data-testid="archive-total">
        {{
          totalMessages
            ? t('settings.chats.total', { n: totalMessages, chats: savedChats }, totalMessages)
            : t('settings.chats.totalNone')
        }}
      </p>
      <input
        v-if="rows.length > SEARCH_FROM || query"
        v-model="query"
        type="search"
        :placeholder="t('settings.chats.search')"
        :aria-label="t('settings.chats.search')"
      />
      <p v-if="!archive.ready">{{ t('settings.chats.loading') }}</p>
      <p v-else-if="!shownRows.length">{{ t('settings.chats.noChats') }}</p>
      <div v-for="row in shownRows" :key="row.id" class="row" data-testid="archive-chat">
        <AccountSummary :title="row.name" :image="row.avatar" :detail="rowMeta(row)" />
        <input
          v-if="row.joined"
          type="checkbox"
          role="switch"
          :checked="row.saving"
          :aria-label="t('settings.chats.saveChat', { name: row.name })"
          data-testid="archive-chat-switch"
          @change="archive.setChat(row.id, ($event.target as HTMLInputElement).checked)"
        />
        <OrbitButton
          v-if="row.count"
          variant="ghost"
          data-testid="archive-chat-delete"
          :icon-label="t('settings.chats.deleteCopyOf', { name: row.name })"
          @click="onDeleteChat(row)"
          ><Trash2 :size="18"
        /></OrbitButton>
      </div>
      <OrbitButton
        v-if="totalMessages"
        variant="danger"
        data-testid="archive-delete-all"
        @click="onDeleteAll"
        >{{ t('settings.chats.deleteAll') }}</OrbitButton
      >
    </template>
  </SC_Settings>
  <p v-else>{{ t('settings.chats.signIn') }}</p>
  <Confirmation
    v-if="question"
    :key="String(question.title)"
    :question="question"
    :on-close="onDismiss(question)"
  />
</template>
