<script setup lang="ts">
import { ref, defineAsyncComponent, onBeforeUnmount } from 'vue'
import {
  Settings2,
  Download,
  ArrowLeft,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Search,
  X,
  MessagesSquare,
} from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { layerRoot } from '@/services/layers/layer-root'
import { shortAddress } from '@/services/user-names'
import { userMark } from '@/helpers/profile/user-mark'
import { copyMatrixDiagnostic } from '@/features/messenger/list/copy-matrix-diagnostic'
import { KIND_CHIPS } from '@/features/messenger/list/use-chat-list'
import { useMessengerActivity } from '@/features/messenger/list/use-messenger-activity'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import AccountSummary from '../controls/account-summary.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import OrbitLoader from '../loader/orbit-loader.vue'
import { useMessengerWindow } from './use-messenger-window'
import ChatRow from './chat-row.vue'
import ChannelRow from './channel-row.vue'
import MessageHit from './message-hit.vue'
import ChatRoom from './chat-room.vue'
import RoomHeading from './room-heading.vue'
import InviteCard from './invite-card.vue'
import { SC_Window, SC_Surface, SC_Preview, SC_List } from './styled'

const emit = defineEmits<{ dock: [node: HTMLElement | null] }>()
const portal = layerRoot()
const { t } = useI18n()
const { label } = useMessengerActivity({ scope: 'list' })
const {
  widget,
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
  mobile,
  full,
  selected,
  target,
  inviter,
  room,
  positions,
  hit,
  roomView,
  current,
  channel,
  detail,
  select,
  clear,
  profile,
  views,
  view,
  screenLabel,
  setBackdrop,
  setPanel,
} = useMessengerWindow()
const ChatSettings = defineAsyncComponent(() => import('./chat-settings.vue'))
const ChatExport = defineAsyncComponent(() => import('./chat-export.vue'))
const GroupInfo = defineAsyncComponent(() => import('./group-info.vue'))
const ChannelRoom = defineAsyncComponent(() => import('./channel-room.vue'))
const HiddenChats = defineAsyncComponent(() => import('./hidden-chats.vue'))
const settings = ref('')
function rules() {
  screen.manageOpen = false
  settings.value = 'screen'
}
function openHidden(id: string) {
  screen.manageOpen = false
  select(id)
}
const exporting = ref(false)
onBeforeUnmount(() => {
  store.closeGroupInfo()
  screen.manageOpen = false
})
</script>
<template>
  <Teleport :to="portal">
    <SC_Surface :ref="setBackdrop" :data-full="full">
      <SC_Window
        :ref="setPanel"
        :role="full ? 'dialog' : 'region'"
        :aria-modal="full || undefined"
        :aria-label="t('messenger.messages')"
        tabindex="-1"
        data-own-hotkeys
        data-testid="orbit-messenger"
        :data-split="full && !mobile"
      >
        <template v-if="!full">
          <button
            type="button"
            class="resize corner"
            data-testid="widget-resize"
            :aria-label="t('messenger.resizeWindow')"
            :title="t('messenger.resizeWindow')"
            @pointerdown="widget.startResize($event, { width: true, height: true })"
            @keydown="widget.resizeByKey"
            @dblclick="widget.reset"
          />
          <span
            class="resize width"
            @pointerdown="widget.startResize($event, { width: true, height: false })"
          />
          <span
            class="resize height"
            @pointerdown="widget.startResize($event, { width: false, height: true })"
          />
        </template>
        <header @pointerdown="widget.move">
          <OrbitButton
            v-if="detail"
            variant="ghost"
            data-back
            :icon-label="t('chat.back')"
            @click="clear"
            ><ArrowLeft :size="21"
          /></OrbitButton>
          <RoomHeading v-if="room && detail" @search="roomView?.toggleSearch()" />
          <h2 v-else>{{ t('messenger.messages') }}</h2>
          <div
            v-if="!detail && (screen.active || screen.hiddenIds.size || screen.showHidden)"
            class="screen"
          >
            <OrbitMenu compact :label="screenLabel" :items="views" @select="view">
              <Eye v-if="screen.showHidden" :size="19" /><EyeOff v-else :size="19" />
            </OrbitMenu>
            <b v-if="screen.hiddenWithNew">{{
              screen.hiddenWithNew > 99 ? '99+' : screen.hiddenWithNew
            }}</b>
          </div>
          <OrbitButton
            v-if="!detail"
            variant="ghost"
            data-testid="chat-settings"
            :icon-label="t('messenger.chatSettings')"
            @click="settings = 'privacy'"
            ><Settings2 :size="19"
          /></OrbitButton>
          <OrbitButton
            v-if="!detail"
            variant="ghost"
            data-testid="export-all"
            :icon-label="t('messenger.export.all')"
            @click="exporting = true"
            ><Download :size="19"
          /></OrbitButton>
          <OrbitButton
            v-if="!mobile"
            variant="ghost"
            :icon-label="t(full ? 'appMenu.minimize' : 'appMenu.fullscreen')"
            @click="store.isFullScreen = !full"
          >
            <Minimize2 v-if="full" :size="19" /><Maximize2 v-else :size="19" />
          </OrbitButton>
          <OrbitButton
            variant="ghost"
            :icon-label="t('messenger.close')"
            @click="store.closeFullScreen()"
            ><X :size="21"
          /></OrbitButton>
        </header>
        <div class="call-dock" :ref="(node) => emit('dock', node as HTMLElement | null)" />
        <div v-if="store.syncError" class="error" role="alert" data-testid="sync-error">
          <span
            >{{ store.syncError }}
            <small v-if="store.syncErrorDetail">{{ store.syncErrorDetail }}</small></span
          >
          <OrbitButton
            v-if="store.syncErrorDetail"
            variant="soft"
            @click="copyMatrixDiagnostic(store.syncErrorDetail)"
          >
            {{ t('appMsg.messenger.copyDiagnostic') }}
          </OrbitButton>
          <OrbitButton v-if="!store.loginLimited" variant="soft" @click="store.retrySync()">{{
            t('appMsg.messenger.syncRetry')
          }}</OrbitButton>
        </div>
        <div v-else-if="label" class="status" role="status">{{ label }}</div>
        <div class="body">
          <SC_List v-show="!detail">
            <div class="search">
              <OrbitField
                v-model="searchQuery"
                type="search"
                data-testid="chat-search-input"
                autocomplete="off"
                enterkeyhint="search"
                :label="t('messenger.listSearch.open')"
                hide-label
                :placeholder="t('messenger.listSearch.placeholder')"
                @keydown.enter.prevent="pickFirst"
              >
                <template #prefix><Search :size="18" /></template>
                <template #suffix
                  ><OrbitButton
                    v-if="searchQuery"
                    variant="ghost"
                    :icon-label="t('messenger.listSearch.close')"
                    @click="closeSearch"
                    ><X :size="17" /></OrbitButton
                ></template>
              </OrbitField>
            </div>
            <div
              v-if="!isSearching"
              role="group"
              :aria-label="t('messenger.filterLabel')"
              class="filters"
            >
              <div v-if="showNetworks" role="group" :aria-label="t('mesh.networks.label')">
                <button
                  v-for="net in filters"
                  :key="net"
                  type="button"
                  :data-network="net"
                  :aria-pressed="networkFilter === net"
                  :class="{ active: networkFilter === net }"
                  @click="filterNetwork(net)"
                >
                  {{
                    net === 'all' ? t('messenger.filterAll') : net === 'mesh' ? 'Mesh' : 'Bastyon'
                  }}
                </button>
              </div>
              <div>
                <button
                  type="button"
                  data-filter="all"
                  :aria-pressed="showAll"
                  @click="store.setChatFilter([])"
                >
                  {{ t('messenger.filterAll') }}
                </button>
                <button
                  type="button"
                  data-filter="unread"
                  :aria-pressed="unreadOnly"
                  @click="store.setChatFilter(unreadOnly ? [] : ['unread'])"
                >
                  {{ t('messenger.filterUnread') }}
                  <b v-if="unreadCount">{{ unreadCount }}</b>
                </button>
                <button
                  type="button"
                  data-filter="invites"
                  :aria-pressed="invitesOnly"
                  @click="store.setChatFilter(invitesOnly ? [] : ['invites'])"
                >
                  {{ t('messenger.filterInvites') }}
                  <b v-if="inviteCount">{{ inviteCount }}</b>
                </button>
              </div>
              <div>
                <button
                  v-for="f in KIND_CHIPS"
                  :key="f.id"
                  type="button"
                  :data-filter="f.id"
                  :aria-pressed="isOn(f.id)"
                  @click="store.toggleChatKind(f.id)"
                >
                  {{ t(f.label) }}
                  <b
                    v-if="!showAll && !isOn(f.id) && hiddenNew[f.id]"
                    :aria-label="t('messenger.filterHasNew', { n: hiddenNew[f.id] })"
                    >{{ hiddenNew[f.id] }}</b
                  >
                </button>
              </div>
            </div>
            <div
              :key="isSearching ? 'search' : 'list'"
              :ref="isSearching ? 'searchListRef' : 'listRef'"
              class="scroll"
              :data-testid="isSearching ? 'chat-search-results' : 'chat-list-scroll'"
            >
              <h3 v-if="isSearching">{{ t('messenger.listSearch.chats') }}</h3>
              <div v-else-if="chatsLoading" role="status" class="empty" data-testid="chats-loading">
                <OrbitLoader v-if="!shown.length" />{{ t('messenger.loadingDialogs') }}
              </div>
              <template v-for="row in isSearching ? foundChats : shown" :key="row.id">
                <ChannelRow
                  v-if="row.channel"
                  :address="row.channel"
                  :selected="selected === row.id"
                  @select="isSearching ? pickChat(row.id) : select(row.id)"
                  @profile="profile"
                />
                <ChatRow
                  v-else-if="row.dialog"
                  :dialog="row.dialog"
                  :selected="selected === row.id"
                  @select="isSearching ? pickChat(row.id) : select(row.id)"
                />
              </template>
              <template v-if="isSearching">
                <p v-if="!foundChats.length">{{ t('messenger.listSearch.noChats') }}</p>
                <h3>{{ t('messenger.listSearch.people') }}</h3>
                <p v-if="tooShort">{{ t('messenger.listSearch.typeMore') }}</p>
                <template v-else>
                  <button
                    v-for="u in shownPeople"
                    :key="u.address"
                    class="person"
                    type="button"
                    data-testid="chat-search-person"
                    @click="pickPerson(u)"
                  >
                    <AccountSummary
                      :title="personName(u)"
                      :image="personAvatar(u)"
                      :detail="shortAddress(u.address)"
                      :mark="userMark(u, u.address)"
                    />
                  </button>
                  <OrbitButton
                    v-if="people.length > shownPeople.length"
                    variant="ghost"
                    @click="peopleExpanded = true"
                    >{{ t('messenger.listSearch.allPeople', { n: people.length }) }}</OrbitButton
                  >
                  <p v-if="peopleLoading" role="status">
                    {{ t('messenger.listSearch.searching') }}
                  </p>
                  <p v-else-if="peopleFailed" role="alert">
                    {{ t('messenger.listSearch.failed') }}
                  </p>
                  <p v-else-if="peopleDone && !people.length">
                    {{ t('messenger.listSearch.noPeople') }}
                  </p>
                </template>
                <template v-if="messagesActive">
                  <h3>{{ t('messenger.listSearch.messages') }}</h3>
                  <template v-for="m in foundMessages" :key="m.chatId + ' ' + m.message.id">
                    <MessageHit
                      v-if="dialogById.has(m.chatId)"
                      :dialog="dialogById.get(m.chatId)!"
                      :message="m.message"
                      :tokens="messageTokens"
                      @click="pickMessage(m)"
                    />
                  </template>
                  <OrbitButton v-if="messagesHasMore" variant="ghost" @click="moreMessages">{{
                    t('messenger.listSearch.moreMessages')
                  }}</OrbitButton>
                  <p v-if="messagesReading" role="status">
                    {{ t('messenger.listSearch.readingMessages') }}
                  </p>
                  <p v-else-if="!foundMessages.length">
                    {{ t('messenger.listSearch.noMessages') }}
                  </p>
                  <p>{{ t('messenger.listSearch.messagesScope') }}</p>
                </template>
              </template>
              <div v-else-if="!shown.length && !chatsLoading" class="empty">
                <template v-if="screenedHere && !screen.showHidden"
                  >{{ t('messenger.screen.allHidden', { n: screenedHere }, screenedHere) }}
                  <OrbitButton variant="soft" @click="screen.toggleShowHidden()">{{
                    t('messenger.screen.showShort')
                  }}</OrbitButton>
                </template>
                <template v-else-if="screen.view === 'only'"
                  >{{ t('messenger.screen.noneHidden') }}
                  <OrbitButton variant="soft" @click="screen.setView('normal')">{{
                    t('messenger.screen.showAllChats')
                  }}</OrbitButton>
                </template>
                <template v-else-if="isOn('channels')"
                  ><strong>{{ t('messenger.channel.emptyTitle') }}</strong
                  >{{ t('messenger.channel.emptyText') }}</template
                >
                <template v-else-if="emptyText">{{ t(emptyText) }}</template>
                <template v-else-if="!store.syncError"
                  ><MessagesSquare :size="32" /><strong>{{ t('messenger.chatsEmptyTitle') }}</strong
                  >{{ t('messenger.chatsEmptyText') }}</template
                >
              </div>
            </div>
          </SC_List>
          <ChatRoom
            ref="roomView"
            v-if="room"
            :key="target || selected"
            :chat-id="selected"
            :target="target"
            :detail="detail"
            :hit="hit"
            :positions="positions"
          />
          <ChannelRoom v-else-if="channel" :key="channel" :address="channel" @profile="profile" />
          <SC_Preview v-else-if="selected || (full && !mobile)">
            <InviteCard
              v-if="inviter !== undefined"
              :key="selected"
              :chat-id="selected"
              :dialog="current"
              :inviter-id="inviter"
            />

            <div v-else class="hint">
              <MessagesSquare :size="36" />{{ t('messenger.selectChatHint') }}
            </div>
          </SC_Preview>
        </div>
      </SC_Window>
    </SC_Surface>
  </Teleport>
  <GroupInfo v-if="store.groupInfoChatId" :key="store.groupInfoChatId" @profile="profile" />
  <HiddenChats v-if="screen.manageOpen" @rules="rules" @select="openHidden" />
  <ChatSettings v-if="settings" :initial="settings" @close="settings = ''" />
  <ChatExport v-if="exporting" @close="exporting = false" />
</template>
