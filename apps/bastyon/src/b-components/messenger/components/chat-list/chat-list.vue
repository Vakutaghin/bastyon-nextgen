<template>
  <SC_ChatListRoot>
    <!-- Что показывать: «Все» или личные, группы и каналы в любом сочетании, как флажки.
         Выбор помнится и общий у окошка и полноэкранного мессенджера. -->
    <SC_SearchBar v-if="searchOpen" role="search">
      <SearchOutlined aria-hidden="true" />
      <SC_SearchInput
        ref="searchInputRef"
        v-model="searchQuery"
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        data-testid="chat-search-input"
        :placeholder="t('messenger.listSearch.placeholder')"
        :aria-label="t('messenger.listSearch.placeholder')"
        @keydown.esc.stop.prevent="closeSearch"
        @keydown.enter.prevent="pickFirst"
      />
      <SC_ChatsLoadingSpinner
        v-if="peopleLoading"
        data-testid="chat-search-loading"
        :aria-label="t('messenger.listSearch.searching')"
      />
      <SC_SearchClose
        type="button"
        data-testid="chat-search-close"
        :aria-label="t('messenger.listSearch.close')"
        :title="t('messenger.listSearch.close')"
        @click="closeSearch"
      >
        <CloseOutlined />
      </SC_SearchClose>
    </SC_SearchBar>
    <SC_ChatFilter
      v-if="!searchOpen && showNetworks"
      role="group"
      :aria-label="t('mesh.networks.label')"
      ><SC_FilterChip
        v-for="net in filters"
        :key="net"
        type="button"
        :data-network="net"
        :aria-pressed="networkFilter === net"
        :class="{ active: networkFilter === net }"
        @click="filterNetwork(net)"
      >
        {{ net === 'all' ? t('messenger.filterAll') : net === 'mesh' ? 'Mesh' : 'Bastyon' }}
      </SC_FilterChip></SC_ChatFilter
    >
    <SC_ChatFilter v-if="!searchOpen" role="group" :aria-label="t('messenger.filterLabel')">
      <SC_FilterChip
        type="button"
        :aria-pressed="showAll"
        :class="{ active: showAll }"
        data-filter="all"
        @click="store.setChatFilter([])"
      >
        {{ t('messenger.filterAll') }}
      </SC_FilterChip>
      <SC_FilterChip
        type="button"
        data-filter="unread"
        :aria-pressed="unreadOnly"
        :class="{ active: unreadOnly }"
        @click="store.setChatFilter(unreadOnly ? [] : ['unread'])"
      >
        {{ t('messenger.filterUnread') }}
        <SC_ChipCount v-if="unreadCount">{{ unreadCount }}</SC_ChipCount>
      </SC_FilterChip>
      <SC_FilterChip
        v-for="f in KIND_CHIPS"
        :key="f.id"
        type="button"
        :aria-pressed="isOn(f.id)"
        :class="{ active: isOn(f.id), channels: f.id === 'channels' }"
        :data-filter="f.id"
        @click="store.toggleChatKind(f.id)"
      >
        <MegaphoneIcon v-if="f.id === 'channels'" />
        <TeamOutlined v-else-if="f.id === 'groups'" />
        {{ t(f.label) }}
        <!-- Новое в невыбранном разделе видно, не переключаясь. -->
        <SC_ChipCount
          v-if="!showAll && !isOn(f.id) && hiddenNew[f.id]"
          :aria-label="t('messenger.filterHasNew', { n: hiddenNew[f.id] })"
        >
          {{ hiddenNew[f.id] }}
        </SC_ChipCount>
      </SC_FilterChip>
      <SC_FilterChip
        type="button"
        data-filter="invites"
        :aria-pressed="invitesOnly"
        :class="{ active: invitesOnly }"
        @click="store.setChatFilter(invitesOnly ? [] : ['invites'])"
      >
        {{ t('messenger.filterInvites') }}
        <SC_ChipCount v-if="inviteCount">{{ inviteCount }}</SC_ChipCount>
      </SC_FilterChip>
      <ChatExport />
    </SC_ChatFilter>
    <SC_ChatList v-if="isSearching" ref="searchListRef" data-testid="chat-search-results">
      <SC_SearchSection>{{ t('messenger.listSearch.chats') }}</SC_SearchSection>
      <template v-for="row in foundChats" :key="row.id">
        <ChannelListItem v-if="row.channel" :address="row.channel" @click="pickChat(row.id)" />
        <ChatListItem v-else-if="row.dialog" :dialog="row.dialog" @click="pickChat(row.id)" />
      </template>
      <SC_SearchNote v-if="foundChats.length === 0">{{
        t('messenger.listSearch.noChats')
      }}</SC_SearchNote>

      <SC_SearchSection>{{ t('messenger.listSearch.people') }}</SC_SearchSection>
      <SC_SearchNote v-if="tooShort">{{ t('messenger.listSearch.typeMore') }}</SC_SearchNote>
      <template v-else>
        <SC_PersonRow
          v-for="u in shownPeople"
          :key="u.address"
          type="button"
          data-testid="chat-search-person"
          @click="pickPerson(u)"
        >
          <Avatar
            :src="personAvatar(u)"
            :alt="personName(u)"
            :fallback-text="personName(u)"
            :size="40"
            :mark="userMark(u, u.address)"
            shape="circle"
          />
          <SC_PersonInfo>
            <SC_PersonName>{{ personName(u) }}</SC_PersonName>
            <SC_PersonAddress>{{ shortAddress(u.address) }}</SC_PersonAddress>
          </SC_PersonInfo>
        </SC_PersonRow>
        <!-- Людей из сети сначала три, как в Telegram: ниже — сообщения. -->
        <SC_SearchMore
          v-if="people.length > shownPeople.length"
          type="button"
          data-testid="chat-search-all-people"
          @click="peopleExpanded = true"
        >
          {{ t('messenger.listSearch.allPeople', { n: people.length }) }}
        </SC_SearchMore>
        <SC_ChatsLoading v-if="peopleLoading && people.length === 0">
          <SC_ChatsLoadingSpinner aria-hidden="true" />
          {{ t('messenger.listSearch.searching') }}
        </SC_ChatsLoading>
        <SC_SearchNote v-else-if="peopleFailed">{{
          t('messenger.listSearch.failed')
        }}</SC_SearchNote>
        <SC_SearchNote v-else-if="peopleDone && people.length === 0">
          {{ t('messenger.listSearch.noPeople') }}
        </SC_SearchNote>
      </template>

      <!-- Сообщения во всех чатах — то, что есть на устройстве (use-message-search). -->
      <template v-if="messagesActive">
        <SC_SearchSection>{{ t('messenger.listSearch.messages') }}</SC_SearchSection>
        <template v-for="hit in foundMessages" :key="`${hit.chatId} ${hit.message.id}`">
          <MessageHitRow
            v-if="dialogById.get(hit.chatId)"
            :dialog="dialogById.get(hit.chatId)!"
            :message="hit.message"
            :tokens="messageTokens"
            @click="pickMessage(hit)"
          />
        </template>
        <SC_SearchMore
          v-if="messagesHasMore"
          type="button"
          data-testid="chat-search-more-messages"
          @click="moreMessages"
        >
          {{ t('messenger.listSearch.moreMessages') }}
        </SC_SearchMore>
        <SC_ChatsLoading v-if="messagesReading" data-testid="chat-search-reading">
          <SC_ChatsLoadingSpinner aria-hidden="true" />
          {{ t('messenger.listSearch.readingMessages') }}
        </SC_ChatsLoading>
        <SC_SearchNote v-else-if="foundMessages.length === 0">
          {{ t('messenger.listSearch.noMessages') }}
        </SC_SearchNote>
        <SC_SearchHint>{{ t('messenger.listSearch.messagesScope') }}</SC_SearchHint>
      </template>
    </SC_ChatList>
    <SC_ChatList v-else ref="listRef" data-testid="chat-list-scroll">
      <SC_ChatsLoading v-if="chatsLoading" data-testid="chats-loading">
        <SC_ChatsLoadingSpinner aria-hidden="true" />
        {{ t('messenger.loadingDialogs') }}
      </SC_ChatsLoading>
      <template v-for="row in shown" :key="row.id">
        <ChannelListItem v-if="row.channel" :address="row.channel" @click="onSelect(row.id)" />
        <ChatListItem
          v-else-if="row.dialog"
          :dialog="row.dialog"
          @click="emit('select', row.id, invitesOnly)"
        />
      </template>

      <!-- Всё, что подходит под раздел, спрятал фильтр входящих: сказать, а не показать пустоту. -->
      <SC_EmptyHint
        v-if="shown.length === 0 && screenedHere > 0 && !screen.showHidden"
        class="screened"
        data-testid="chats-all-screened"
      >
        <EyeOffIcon />
        <span>{{ t('messenger.screen.allHidden', { n: screenedHere }, screenedHere) }}</span>
        <SC_EmptyAction type="button" @click="screen.toggleShowHidden()">
          {{ t('messenger.screen.showShort') }}
        </SC_EmptyAction>
      </SC_EmptyHint>
      <!-- «Только скрытые», а скрытых в разделе нет — вернуть обычный список. -->
      <SC_EmptyHint
        v-else-if="shown.length === 0 && screen.view === 'only'"
        data-testid="chats-none-screened"
      >
        <EyeOffIcon />
        <span>{{ t('messenger.screen.noneHidden') }}</span>
        <SC_EmptyAction type="button" @click="screen.setView('normal')">
          {{ t('messenger.screen.showAllChats') }}
        </SC_EmptyAction>
      </SC_EmptyHint>
      <SC_EmptyHint v-else-if="shown.length === 0 && isOn('channels')" data-testid="channels-empty">
        <MegaphoneIcon />
        <strong>{{ t('messenger.channel.emptyTitle') }}</strong>
        <span>{{ t('messenger.channel.emptyText') }}</span>
      </SC_EmptyHint>
      <SC_EmptyHint v-else-if="shown.length === 0 && emptyText && !chatsLoading">
        <span>{{ t(emptyText) }}</span>
      </SC_EmptyHint>
      <!-- Пустой список без подписи выглядел как сбой. Ошибку синка показывает свой баннер. -->
      <SC_EmptyHint
        v-else-if="shown.length === 0 && !chatsLoading && !store.syncError"
        data-testid="chats-empty"
      >
        <MessageOutlined />
        <strong>{{ t('messenger.chatsEmptyTitle') }}</strong>
        <span>{{ t('messenger.chatsEmptyText') }}</span>
      </SC_EmptyHint>
    </SC_ChatList>
  </SC_ChatListRoot>
</template>

<script setup lang="ts">
import ChatExport from '../chat-room/chat-export.vue'

import { useI18n } from 'vue-i18n'
import {
  CloseOutlined,
  EyeOffIcon,
  MegaphoneIcon,
  MessageOutlined,
  SearchOutlined,
  TeamOutlined,
} from '@/components/icons'
import Avatar from '@/components/avatar/avatar.vue'
import { userMark } from '@/helpers/profile/user-mark'
import { shortAddress } from '@/services/user-names'
import ChatListItem from '../chat-list-item/chat-list-item.vue'
import ChannelListItem from '../channel-list-item/channel-list-item.vue'
import { chatSearchOpen } from './chat-search-state'
import MessageHitRow from './message-hit-row.vue'
import {
  SC_ChatFilter,
  SC_ChatList,
  SC_ChatListRoot,
  SC_ChatsLoading,
  SC_ChatsLoadingSpinner,
  SC_ChipCount,
  SC_EmptyAction,
  SC_EmptyHint,
  SC_FilterChip,
  SC_PersonAddress,
  SC_PersonInfo,
  SC_PersonName,
  SC_PersonRow,
  SC_SearchBar,
  SC_SearchClose,
  SC_SearchHint,
  SC_SearchInput,
  SC_SearchMore,
  SC_SearchNote,
  SC_SearchSection,
} from './styled'

import type { Dialog } from '@/features/messenger/types'
import { useChatList, KIND_CHIPS } from '@/features/messenger/list/use-chat-list'
const props = defineProps<{ dialogs: Dialog[] }>()
const emit = defineEmits<{ select: [id: string, reviewInvite?: boolean] }>()
const { t } = useI18n()
const {
  store,
  screen,
  unreadOnly,
  unreadCount,
  invitesOnly,
  networkFilter,
  filterNetwork,
  showNetworks,
  filters,
  showAll,
  isOn,
  chatsLoading,
  inviteCount,
  screenedHere,
  shown,
  searchOpen,
  searchQuery,
  isSearching,
  foundChats,
  tooShort,
  people,
  peopleLoading,
  peopleDone,
  peopleFailed,
  closeSearch,
  peopleExpanded,
  shownPeople,
  dialogById,
  messagesActive,
  messageTokens,
  foundMessages,
  messagesHasMore,
  messagesReading,
  moreMessages,
  personName,
  personAvatar,
  pickChat,
  pickPerson,
  pickMessage,
  pickFirst,
  emptyText,
  hiddenNew,
} = useChatList(props, chatSearchOpen, { select: onSelect })
function onSelect(id: string): void {
  emit('select', id)
}
</script>
