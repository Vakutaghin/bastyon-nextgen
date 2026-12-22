<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Megaphone, Ellipsis } from '@lucide/vue'
import { useChannelRow } from '@/features/messenger/list/use-channel-row'
import {
  CHANNEL_RECENT,
  useMessengerChannelsStore,
} from '@/features/messenger/store/messenger-channels-store'
import { useStopChannel } from '@/features/messenger/list/use-stop-channel'
import AccountSummary from '../controls/account-summary.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import { SC_Row } from './rows.styled'
const props = defineProps<{ address: string; selected?: boolean; preview?: boolean }>()
const emit = defineEmits<{ select: []; profile: [address: string] }>()
const { t } = useI18n()
const { summary, last, author, newCount, newTitle, kindLabel, time } = useChannelRow(props)
const channels = useMessengerChannelsStore()
const stop = useStopChannel()
const items = computed(() =>
  ['openProfile', ...(newCount.value ? ['markRead'] : []), 'stop'].map((id) => ({
    id,
    label: t('messenger.channel.' + id),
  }))
)
function action(id: string) {
  if (id === 'openProfile') emit('profile', props.address)
  if (id === 'markRead') channels.markAllSeen(props.address)
  if (id === 'stop') stop(props.address, author.value.name)
}
</script>
<template>
  <SC_Row
    :data-preview="preview"
    data-channel
    :data-unread="!!newCount"
    :data-selected="selected"
    data-testid="chat-row"
  >
    <component
      :is="preview ? 'div' : 'button'"
      :type="preview ? undefined : 'button'"
      class="main"
      :aria-current="selected || undefined"
      @click="!preview && emit('select')"
    >
      <AccountSummary
        :title="author.name"
        :image="author.avatar"
        :mark="author.mark || (author.verified ? 'verified' : null)"
      >
        <template #icon><Megaphone :size="21" /></template>
        <template #badge>
          <Megaphone :size="15" :aria-label="t('messenger.channel.kind')" />
          <time>{{ time }}</time>
        </template>
        <template #detail>
          <small v-if="last"
            >{{ kindLabel }}{{ kindLabel && last.text ? ' - ' : '' }}{{ last.text }}</small
          >
          <small v-else>{{
            t(summary ? 'messenger.channel.noPosts' : 'messenger.channel.loading')
          }}</small>
        </template>
      </AccountSummary>
      <b v-if="newCount" :aria-label="newTitle">{{
        newCount >= CHANNEL_RECENT ? CHANNEL_RECENT + '+' : newCount
      }}</b>
    </component>
    <OrbitMenu compact :label="t('messenger.channel.menu')" :items="items" @select="action"
      ><Ellipsis :size="19"
    /></OrbitMenu>
  </SC_Row>
</template>
