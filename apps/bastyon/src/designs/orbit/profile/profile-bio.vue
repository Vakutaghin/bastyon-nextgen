<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { usePreviewLink } from '../explorer/use-tx-preview'
import { useProfileChannel } from '@/features/messenger/room/use-profile-channel'
import { computed } from 'vue'
import { Megaphone, X } from '@lucide/vue'
import { useMessengerStore } from '@/features/messenger/store'
import { defineAsyncComponent, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  Award,
  Crown,
  Flag,
  BadgeCheck,
  Bell,
  BellRing,
  CalendarDays,
  Copy,
  ExternalLink,
  Gift,
  Globe,
  Link2,
  MessageCircle,
  Plus,
  Pencil,
  ShieldBan,
  Share2,
  Star,
} from '@lucide/vue'
import { formatLongDate } from '@/helpers/common/date-formatter'
import { formatReputation } from '@/features/profile/format-about'
import { publicationsCount } from '@/features/profile/publications-count'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitMenu from '../overlays/orbit-menu.vue'
import Confirmation from '../actions/confirmation.vue'
import { usePaidProfileButton } from '@/features/money/subscriptions/use-paid-profile-button'
import { useBio } from './use-bio'
import { SC_Bio, SC_Cover } from './styled'
const { open: openChain, explorerRouteFor } = usePreviewLink()
const EditDialog = defineAsyncComponent(() => import('./edit-dialog.vue'))
const editOpen = ref(false)
const PeopleDialog = defineAsyncComponent(() => import('./people-dialog.vue'))
const props = defineProps<{ profile: UserProfile; pending: boolean }>()
defineEmits<{ compose: []; updated: [patch: Partial<UserProfile>] }>()
const { t } = useI18n()
const {
  about,
  expanded,
  canExpand,
  avatar,
  cover,
  failed,
  site,
  badges,
  badge,
  classic,
  question,
  copy,
  feedback,
  menu,
  share,
  donate,
  isOwnProfile,
  canShowSubscribe,
  isBlocked,
  isBlockPending,
  onBlockClick,
  isSubscribed,
  isSubscribedPrivate,
  isSubscriptionUnknown,
  isSubscribePending,
  onPrimaryClick,
  onBellClick,
  listOpen,
  listType,
  listHiddenAddresses,
  openList,
} = useBio(props)
const { canShowChannel, isChannelOn, onChannelClick, onChannelStop } = useProfileChannel(
  computed(() => props.profile.address),
  computed(() => props.profile.name || props.profile.address)
)
const { price, subLabel, openModal } = usePaidProfileButton({
  get address() {
    return props.pending || isOwnProfile.value ? '' : props.profile.address
  },
  get settings() {
    return props.profile.accSet as Record<string, unknown> | undefined
  },
})
const route = useRoute()
const router = useRouter()
async function scrollToPosts() {
  if (route.query.tab) await router.replace({ query: {} })
  document.getElementById('profile-posts')?.scrollIntoView({ block: 'start' })
}
</script>
<template>
  <SC_Cover v-if="cover && !failed" data-testid="profile-cover"
    ><img :src="cover" alt="" referrerpolicy="no-referrer" @error="failed = true"
  /></SC_Cover>
  <SC_Bio data-testid="profile-bio">
    <div class="identity">
      <div class="portrait">
        {{ (profile.name || profile.address).charAt(0).toUpperCase()
        }}<img
          v-if="avatar"
          :key="avatar"
          :src="avatar"
          alt=""
          referrerpolicy="no-referrer"
          @error="($event.target as HTMLImageElement).hidden = true"
        />
      </div>
      <div class="name">
        <h2>{{ profile.name || profile.address }}</h2>
        <div class="metadata">
          <div class="reputation">
            <Star :size="16" fill="currentColor" />{{ t('profile.reputation') }}
            {{ formatReputation(profile.reputation) }}
          </div>
          <div v-if="badges.length" class="badges" data-testid="profile-badges">
            <button
              v-for="key in badges"
              :key="key"
              :aria-expanded="badge === key"
              @click="badge = badge === key ? undefined : key"
            >
              <BadgeCheck v-if="key === 'verified'" :size="16" /><Crown
                v-else-if="key === 'moderator'"
                :size="16"
              /><Flag v-else-if="key === 'shark'" :size="16" /><Award v-else :size="16" />{{
                t('profile.badges.' + key)
              }}
            </button>
          </div>
        </div>
      </div>
      <OrbitMenu compact :label="t('profile.share')" :items="menu" @select="share"
        ><Share2 :size="19"
      /></OrbitMenu>
      <div v-if="!pending" class="stats">
        <button @click="openList('followers')">
          <b>{{ profile.subscribers_count || 0 }}</b
          >{{ t('profile.subscribers') }}
        </button>
        <button @click="openList('following')">
          <b>{{ profile.subscribes_count || 0 }}</b
          >{{ t('profile.subscriptions') }}
        </button>
        <button @click="scrollToPosts" data-testid="profile-publications">
          <b>{{ publicationsCount(profile) }}</b
          >{{ t('profile.tabs.posts') }}
        </button>
      </div>
    </div>
    <p v-if="badge" class="hint">
      {{ t('profile.badgeHints.' + badge) }}
      <TopicLink topic="account-badges">{{ t('profile.badgeMore') }}</TopicLink>
    </p>
    <p v-if="about" class="about" dir="auto">
      <span v-html="about" />
      <button v-if="canExpand" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ t(expanded ? 'comments.collapse' : 'postCard.showFull') }}
      </button>
    </p>
    <div class="actions" v-if="!pending && (isOwnProfile || canShowSubscribe)">
      <template v-if="isOwnProfile"
        ><OrbitButton @click="$emit('compose')"
          ><Plus :size="18" />{{ t('postCard.createPost') }}</OrbitButton
        >
        <OrbitButton
          variant="soft"
          data-testid="profile-edit"
          :title="t('editProfile.edit')"
          :icon-label="t('editProfile.edit')"
          @click="editOpen = true"
          ><Pencil :size="18"
        /></OrbitButton>
      </template>
      <template v-else-if="canShowSubscribe">
        <template v-if="!isBlocked">
          <OrbitButton
            :busy="isSubscribePending || isSubscriptionUnknown"
            :variant="isSubscribed ? 'soft' : 'primary'"
            @click="onPrimaryClick"
            >{{
              t(
                isSubscriptionUnknown
                  ? 'relations.loading'
                  : isSubscribed
                    ? 'subscriptions.subscribed'
                    : 'subscriptions.subscribe'
              )
            }}</OrbitButton
          >
          <OrbitButton
            variant="soft"
            :disabled="isSubscribePending || isSubscriptionUnknown"
            :aria-pressed="isSubscribedPrivate"
            :icon-label="
              t(
                isSubscribedPrivate
                  ? 'subscriptions.disableNotifications'
                  : 'subscriptions.enableNotifications'
              )
            "
            @click="onBellClick"
            ><BellRing v-if="isSubscribedPrivate" :size="18" /><Bell v-else :size="18"
          /></OrbitButton>
          <a
            class="shortcut"
            :href="classic + '?chat=1'"
            @click.exact.prevent="
              useMessengerStore().openInviteWithAddress(profile.address, profile)
            "
            :aria-label="t('profile.startChat')"
            :title="t('profile.startChat')"
            ><MessageCircle :size="18"
          /></a>
          <OrbitButton
            variant="soft"
            :icon-label="t('donate.tip')"
            :title="t('donate.tip')"
            @click="donate"
            ><Gift :size="18"
          /></OrbitButton>
        </template>
        <OrbitButton v-else variant="soft" :busy="isBlockPending" @click="onBlockClick">{{
          t('comments.unblock')
        }}</OrbitButton>
      </template>
    </div>
    <div class="paid" v-if="!pending && !isBlocked && (isOwnProfile || (price && price > 0))">
      <RouterLink v-if="isOwnProfile" to="/paid-subscriptions?tab=subscribers"
        ><Crown :size="17" />{{ t('paidSubscriptions.subscribers.title') }}</RouterLink
      >
      <OrbitButton
        v-else-if="canShowSubscribe"
        variant="soft"
        aria-haspopup="dialog"
        data-testid="paid-profile"
        @click="openModal"
        ><Crown :size="17" />{{ t('paidSubscriptions.profile.own') }} {{ subLabel }}</OrbitButton
      >
      <a v-else href="/"
        ><Crown :size="17" />{{ t('paidSubscriptions.profile.own') }} {{ subLabel }}</a
      >
    </div>
    <div class="actions" v-if="!pending && canShowChannel && !isBlocked">
      <OrbitButton variant="soft" data-testid="profile-channel" @click="onChannelClick"
        ><Megaphone :size="17" />{{
          t(isChannelOn ? 'messenger.channel.openInMessenger' : 'messenger.channel.readInMessenger')
        }}</OrbitButton
      >
      <OrbitButton
        variant="ghost"
        v-if="isChannelOn"
        :icon-label="t('messenger.channel.stop')"
        data-testid="profile-channel-stop"
        @click="onChannelStop"
        ><X :size="17"
      /></OrbitButton>
    </div>
    <details data-testid="profile-details">
      <summary>{{ t('profile.more') }}</summary>
      <button class="address" :title="t('profile.copyAddress')" @click="copy">
        <Copy :size="16" />{{ profile.address }}
      </button>
      <small v-if="feedback" role="status">{{
        t(feedback === 'postCard.linkCopied' ? 'profile.addressCopied' : feedback)
      }}</small>
      <RouterLink
        custom
        v-slot="{ href }"
        :to="explorerRouteFor({ kind: 'account', address: profile.address })"
        ><a :href="href" @click="openChain($event, { kind: 'account', address: profile.address })"
          ><Link2 :size="16" />{{ t('chainInfo.action') }}</a
        ></RouterLink
      >
      <a v-if="site" :href="site" target="_blank" rel="noopener noreferrer ugc"
        ><Globe :size="16" />{{ site }}</a
      >
      <span v-if="profile.regdate"
        ><CalendarDays :size="16" />{{ t('profile.registered') }}
        {{ formatLongDate(profile.regdate * 1000) }}</span
      >
      <a :href="classic"><ExternalLink :size="16" />{{ t('profile.title') }} (Classic)</a>
      <OrbitButton
        v-if="canShowSubscribe && !isBlocked"
        variant="ghost"
        :busy="isBlockPending"
        @click="onBlockClick"
        ><ShieldBan :size="16" />{{ t('comments.block') }}</OrbitButton
      >
    </details>
    <EditDialog
      v-if="editOpen && isOwnProfile && !pending"
      :open="editOpen"
      :profile="profile"
      @updated="$emit('updated', $event)"
      @close="editOpen = false"
    />
    <PeopleDialog
      v-if="listOpen"
      :address="profile.address"
      :kind="listType"
      :hidden="listHiddenAddresses"
      @close="listOpen = false"
    />
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
  </SC_Bio>
</template>
