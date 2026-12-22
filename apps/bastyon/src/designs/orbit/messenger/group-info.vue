<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { computed, ref } from 'vue'
import { MessageCircle, Eye, EyeOff, Users } from '@lucide/vue'
import { useGroupInfo } from '@/features/messenger/room/use-group-info'
import { GROUP_ENCRYPTION_MEMBER_LIMIT } from '@/features/messenger/store/consts'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import AccountSummary from '../controls/account-summary.vue'
import { SC_Settings } from './settings.styled'
const emit = defineEmits<{ profile: [address: string] }>()
const {
  store,
  t,
  dialog,
  members,
  loaded,
  ignoreBusy,
  toggleIgnored,
  memberCount,
  query,
  shown,
  memberSub,
  toggleMuted,
  canSetMentions,
  toggleMentions,
  onlyMentions,
  leave,
  writeTo,
  SEARCH_FROM,
} = useGroupInfo()
const leaving = ref(false)
const memberId = ref('')
const person = computed(() => members.value.find((m) => m.id === memberId.value && !m.isMe))
function profile(address: string | null) {
  if (address) {
    store.closeGroupInfo()
    emit('profile', address)
  }
}
async function ignore() {
  const m = person.value
  if (!m || ignoreBusy.value) return
  await toggleIgnored(m.id)
  memberId.value = ''
}
</script>
<template>
  <OrbitDialog
    v-if="dialog?.group"
    :open="true"
    :title="t('messenger.group.info')"
    @update:open="store.closeGroupInfo()"
  >
    <template #context><TopicLink topic="chat-encryption#groups" /></template>
    <SC_Settings>
      <AccountSummary
        :title="dialog.partner.name"
        :image="dialog.partner.avatar"
        :detail="t(dialog.group.isPublic ? 'messenger.group.kindPublic' : 'messenger.group.kind')"
        ><template #icon><Users :size="22" /></template
      ></AccountSummary>
      <p v-if="dialog.group.topic">{{ dialog.group.topic }}</p>
      <p v-if="dialog.group.unencrypted" data-testid="group-unencrypted-note" role="alert">
        {{
          dialog.group.unencrypted === 'public'
            ? t('messenger.group.unencryptedPublic')
            : t('messenger.group.unencryptedLarge', { n: GROUP_ENCRYPTION_MEMBER_LIMIT })
        }}
      </p>
      <div class="options">
        <OrbitButton
          v-if="canSetMentions"
          variant="soft"
          class="mentions-only"
          data-testid="group-mentions"
          :aria-pressed="onlyMentions"
          @click="toggleMentions"
          >{{ t('messenger.notifyMentions') }}</OrbitButton
        >
        <OrbitButton variant="soft" data-testid="group-mute" @click="toggleMuted">{{
          t(dialog.muted ? 'messenger.notifyOn' : 'messenger.notifyOff')
        }}</OrbitButton>
        <OrbitButton variant="ghost" data-testid="group-leave" @click="leaving = true">{{
          t('messenger.group.leave')
        }}</OrbitButton>
      </div>
      <h3>{{ t('messenger.group.showMembers') }} ({{ memberCount }})</h3>
      <input
        v-if="members.length > SEARCH_FROM || query"
        v-model="query"
        type="search"
        :aria-label="t('messenger.group.searchMembers')"
        :placeholder="t('messenger.group.searchMembers')"
      />
      <p v-if="!loaded">{{ t('messenger.group.notLoaded') }}</p>
      <p v-else-if="!shown.length">{{ t('messenger.group.noMatches') }}</p>
      <div v-else data-testid="group-members">
        <div v-for="m in shown" :key="m.id" class="row">
          <button type="button" class="person" :disabled="!m.address" @click="profile(m.address)">
            <AccountSummary
              :title="m.name + (m.isMe ? ' (' + t('messenger.you') + ')' : '')"
              :detail="memberSub(m)"
              :image="m.avatar"
              :mark="m.mark"
            />
          </button>
          <template v-if="!m.isMe">
            <OrbitButton
              v-if="m.address"
              variant="soft"
              :icon-label="t('messenger.group.writePrivately') + ' ' + m.name"
              @click="writeTo(m.address)"
              ><MessageCircle :size="17"
            /></OrbitButton>
            <OrbitButton
              variant="ghost"
              :disabled="ignoreBusy"
              :icon-label="
                t(m.ignored ? 'messenger.unmuteUser' : 'messenger.muteUser') + ' ' + m.name
              "
              @click="memberId = m.id"
              ><Eye v-if="m.ignored" :size="17" /><EyeOff v-else :size="17"
            /></OrbitButton>
          </template>
        </div>
      </div>
    </SC_Settings>
  </OrbitDialog>
  <OrbitDialog v-if="dialog" v-model:open="leaving" :title="t('messenger.group.leaveConfirmTitle')">
    {{ t('messenger.group.leaveConfirmText', { name: dialog.partner.name }) }}
    <template #actions
      ><OrbitButton variant="ghost" @click="leaving = false">{{
        t('messenger.cancel')
      }}</OrbitButton
      ><OrbitButton variant="danger" @click="leave">{{
        t('messenger.group.leave')
      }}</OrbitButton></template
    >
  </OrbitDialog>
  <OrbitDialog
    v-if="person"
    :open="true"
    :persistent="ignoreBusy"
    :title="t(person.ignored ? 'messenger.unmuteConfirmTitle' : 'messenger.muteConfirmTitle')"
    @update:open="memberId = ''"
  >
    <strong>{{ person.name }}</strong>
    <p>{{ t('messenger.muteExplain') }}</p>
    <template #actions
      ><OrbitButton :busy="ignoreBusy" @click="ignore">{{
        t(person.ignored ? 'messenger.unmuteUser' : 'messenger.muteUser')
      }}</OrbitButton></template
    >
  </OrbitDialog>
</template>
