<script setup lang="ts">
import { X } from '@lucide/vue'
import { useChatRules } from '@/features/messenger/room/use-chat-rules'
import { shortAddress } from '@/services/user-names'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
import AccountSummary from '../controls/account-summary.vue'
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
<template>
  <p>{{ t('settings.chats.screenHint') }}</p>
  <OrbitSwitch
    :model-value="screen.prefs.reputation.on"
    :label="t('settings.chats.screenReputation')"
    :description="t('settings.chats.screenReputationHint')"
    data-testid="screen-reputation"
    @update:model-value="screen.setReputation($event)"
  />
  <label v-if="screen.prefs.reputation.on"
    >{{ t('settings.chats.screenReputationValue')
    }}<input
      type="number"
      step="1"
      inputmode="numeric"
      :value="screen.prefs.reputation.below"
      data-testid="screen-reputation-below"
      @change="onBelow"
  /></label>
  <template v-for="mark in SCREEN_MARKS" :key="mark">
    <strong>{{ t(`settings.chats.screenMark_${mark}`) }}</strong>
    <p>{{ t(`settings.chats.screenMark_${mark}Hint`) }}</p>
    <div class="options" role="group" :aria-label="t(`settings.chats.screenMark_${mark}`)">
      <OrbitButton
        v-for="rule in MARK_RULES"
        :key="rule"
        :aria-pressed="screen.prefs.marks[mark] === rule"
        :data-testid="'screen-mark-' + mark + '-' + rule"
        :variant="screen.prefs.marks[mark] === rule ? 'soft' : 'ghost'"
        @click="screen.setMark(mark, rule)"
        >{{ t(`settings.chats.screenRule_${rule}`) }}</OrbitButton
      >
    </div>
  </template>
  <small>{{ t('settings.chats.screenOnlyHint') }}</small>
  <h3>{{ t('settings.chats.screenPeople') }}</h3>
  <p v-if="messenger.dialogs.length" data-testid="screen-hidden-count">
    {{
      screen.hiddenIds.size
        ? t('settings.chats.screenHiddenNow', { n: screen.hiddenIds.size }, screen.hiddenIds.size)
        : t('settings.chats.screenHiddenNone')
    }}
  </p>
  <p>{{ t('settings.chats.screenPeopleHint') }}</p>
  <form class="row" @submit.prevent="onAdd">
    <input
      v-model="nick"
      :disabled="adding"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      :placeholder="t('settings.chats.screenAddPlaceholder')"
      :aria-label="t('settings.chats.screenAddPlaceholder')"
      data-testid="screen-add-input"
    />
    <OrbitButton type="submit" :busy="adding" :disabled="!nick.trim()" data-testid="screen-add">{{
      t('settings.chats.screenAdd')
    }}</OrbitButton>
  </form>
  <p v-if="addError" role="alert">{{ addError }}</p>
  <template v-for="p in people" :key="p.address">
    <div class="row" data-testid="screen-person">
      <AccountSummary :title="p.name" :image="p.avatar" :detail="shortAddress(p.address)" />
      <OrbitButton
        variant="ghost"
        :icon-label="t('settings.chats.screenRemoveOf', { name: p.name })"
        data-testid="screen-person-remove"
        @click="screen.setPerson(p.address, null)"
        ><X :size="18"
      /></OrbitButton>
    </div>
    <div class="options" role="group" :aria-label="p.name">
      <OrbitButton
        v-for="rule in PERSON_RULES"
        :key="rule"
        :aria-pressed="p.rule === rule"
        :data-testid="'screen-person-' + rule"
        :variant="p.rule === rule ? 'soft' : 'ghost'"
        @click="screen.setPerson(p.address, rule)"
        >{{ t(`settings.chats.screenPerson_${rule}`) }}</OrbitButton
      >
    </div>
  </template>
</template>
