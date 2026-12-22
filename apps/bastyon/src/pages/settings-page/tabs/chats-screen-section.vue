<template>
  <!-- Фильтр входящих: правила и люди. Только на этом устройстве. -->
  <SC_ArchiveHead data-settings-section="screen">
    <SC_SystemTitle
      >{{ t('settings.chats.screen') }} <HelpLink topic="chats#screen"
    /></SC_SystemTitle>
    <SC_SystemHint>{{ t('settings.chats.screenHint') }}</SC_SystemHint>
  </SC_ArchiveHead>
  <SC_SystemSection>
    <SC_ScreenRow>
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t('settings.chats.screenReputation') }}</SC_SystemTitle>
        <SC_SystemHint>{{ t('settings.chats.screenReputationHint') }}</SC_SystemHint>
      </SC_SystemLabel>
      <SC_ScreenControls>
        <SC_ScreenNumber
          type="number"
          inputmode="numeric"
          step="1"
          :value="screen.prefs.reputation.below"
          :disabled="!screen.prefs.reputation.on"
          :aria-label="t('settings.chats.screenReputationValue')"
          data-testid="screen-reputation-below"
          @change="onBelow"
        />
        <Switch
          :checked="screen.prefs.reputation.on"
          :aria-label="t('settings.chats.screenReputation')"
          data-testid="screen-reputation"
          @change="(on: boolean) => screen.setReputation(on === true)"
        />
      </SC_ScreenControls>
    </SC_ScreenRow>

    <SC_ScreenRow v-for="mark in SCREEN_MARKS" :key="mark">
      <SC_SystemLabel>
        <SC_SystemTitle>{{ t(`settings.chats.screenMark_${mark}`) }}</SC_SystemTitle>
        <SC_SystemHint>{{ t(`settings.chats.screenMark_${mark}Hint`) }}</SC_SystemHint>
      </SC_SystemLabel>
      <SC_ScaleRow role="radiogroup" :aria-label="t(`settings.chats.screenMark_${mark}`)">
        <SC_ScaleButton
          v-for="rule in MARK_RULES"
          :key="rule"
          type="button"
          role="radio"
          :active="screen.prefs.marks[mark] === rule"
          :aria-checked="screen.prefs.marks[mark] === rule"
          :data-testid="`screen-mark-${mark}-${rule}`"
          @click="screen.setMark(mark, rule)"
        >
          {{ t(`settings.chats.screenRule_${rule}`) }}
        </SC_ScaleButton>
      </SC_ScaleRow>
    </SC_ScreenRow>
    <SC_SystemHint>{{ t('settings.chats.screenOnlyHint') }}</SC_SystemHint>
  </SC_SystemSection>

  <SC_ArchiveHead>
    <SC_SystemTitle>{{ t('settings.chats.screenPeople') }}</SC_SystemTitle>
    <SC_SystemHint v-if="messenger.dialogs.length" data-testid="screen-hidden-count">
      {{
        screen.hiddenIds.size
          ? t('settings.chats.screenHiddenNow', { n: screen.hiddenIds.size }, screen.hiddenIds.size)
          : t('settings.chats.screenHiddenNone')
      }}
    </SC_SystemHint>
  </SC_ArchiveHead>
  <SC_ArchiveLead>{{ t('settings.chats.screenPeopleHint') }}</SC_ArchiveLead>

  <SC_ScreenPeople>
    <SC_ScreenAdd @submit.prevent="onAdd">
      <SC_ScreenInput
        v-model="nick"
        type="text"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="done"
        :placeholder="t('settings.chats.screenAddPlaceholder')"
        :aria-label="t('settings.chats.screenAddPlaceholder')"
        data-testid="screen-add-input"
      />
      <SC_ScreenAddButton type="submit" :disabled="adding || !nick.trim()" data-testid="screen-add">
        {{ t('settings.chats.screenAdd') }}
      </SC_ScreenAddButton>
    </SC_ScreenAdd>
    <SC_ScreenError v-if="addError" role="alert" data-testid="screen-add-error">
      {{ addError }}
    </SC_ScreenError>

    <SC_ArchiveList v-if="people.length">
      <SC_ArchiveRow v-for="p in people" :key="p.address" data-testid="screen-person">
        <Avatar :src="p.avatar" :alt="p.name" :fallback-text="p.name" :size="36" shape="circle" />
        <SC_ArchiveInfo>
          <SC_ArchiveName>{{ p.name }}</SC_ArchiveName>
          <SC_ArchiveMeta>{{ shortAddress(p.address) }}</SC_ArchiveMeta>
        </SC_ArchiveInfo>
        <SC_ScreenPersonRule role="radiogroup" :aria-label="p.name">
          <SC_ScaleButton
            v-for="rule in PERSON_RULES"
            :key="rule"
            type="button"
            role="radio"
            :active="p.rule === rule"
            :aria-checked="p.rule === rule"
            :data-testid="`screen-person-${rule}`"
            @click="screen.setPerson(p.address, rule)"
          >
            {{ t(`settings.chats.screenPerson_${rule}`) }}
          </SC_ScaleButton>
        </SC_ScreenPersonRule>
        <SC_ArchiveDelete
          type="button"
          :title="t('settings.chats.screenRemove')"
          :aria-label="t('settings.chats.screenRemoveOf', { name: p.name })"
          data-testid="screen-person-remove"
          @click="screen.setPerson(p.address, null)"
        >
          <CloseOutlined />
        </SC_ArchiveDelete>
      </SC_ArchiveRow>
    </SC_ArchiveList>
  </SC_ScreenPeople>
</template>

<script setup lang="ts">
// Фильтр входящих (lib/chat-screen): кого прятать из списка чатов — по
// репутации, статусу и вручную по нику.

import Switch from '@/components/switch'
import Avatar from '@/components/avatar/avatar.vue'
import { CloseOutlined } from '@/components/icons'
import { shortAddress } from '@/services/user-names'
import {
  SC_ScaleButton,
  SC_ScaleRow,
  SC_SystemHint,
  SC_SystemLabel,
  SC_SystemSection,
  SC_SystemTitle,
} from './system-tab.styled'
import {
  SC_ArchiveDelete,
  SC_ArchiveHead,
  SC_ArchiveInfo,
  SC_ArchiveLead,
  SC_ArchiveList,
  SC_ArchiveMeta,
  SC_ArchiveName,
  SC_ArchiveRow,
} from './chats-tab.styled'
import {
  SC_ScreenAdd,
  SC_ScreenAddButton,
  SC_ScreenControls,
  SC_ScreenError,
  SC_ScreenInput,
  SC_ScreenNumber,
  SC_ScreenPeople,
  SC_ScreenPersonRule,
  SC_ScreenRow,
} from './chats-screen-section.styled'
import HelpLink from '@/b-components/help/help-link.vue'

import { useChatRules } from '@/features/messenger/room/use-chat-rules'

const {
  t,
  screen,
  messenger,
  MARK_RULES,
  SCREEN_MARKS,
  PERSON_RULES,
  people,
  onBelow,
  nick,
  adding,
  addError,
  onAdd,
} = useChatRules()
</script>
