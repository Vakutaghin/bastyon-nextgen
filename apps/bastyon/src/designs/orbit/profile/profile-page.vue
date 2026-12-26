<script setup lang="ts">
import { useProfileChatLink } from '@/features/messenger/room/use-profile-chat-link'
import { ref } from 'vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { useProfileTab, PROFILE_TABS } from '@/features/profile/use-profile-tabs'
import AuthorMedia from './author-media.vue'
import QueueReturn from '../catalog/queue-return.vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, Clock3 } from '@lucide/vue'
import { useProfilePage } from '@/features/profile/use-profile-page'
import { useHistoryNav } from '@/composables/use-history-nav'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import FeedFilters from '../feed/feed-filters.vue'
import { SC_Stream, SC_Notice } from '../feed/styled'
import ProfileBio from './profile-bio.vue'
import AuthorPosts from './author-posts.vue'
import { SC_Profile, SC_Tabs } from './styled'

const login = ref(false)
const tab = useProfileTab()
const { t } = useI18n()
const { state, command, dialog } = useFeedPage(true)
const { canBack, go } = useHistoryNav()
const {
  profile,
  userAddress,
  loading,
  error,
  isOwnPendingProfile,
  onProfileLoaded,
  onProfileEdited,
  retry,
} = useProfilePage()
useProfileChatLink(profile)
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions
      ><QueueReturn /><OrbitButton variant="soft" @click="canBack ? go('back') : command('feed')"
        ><ArrowLeft :size="17" />{{
          t(canBack ? 'header.back' : 'sidebarData.tabs.feed')
        }}</OrbitButton
      ></template
    >
    <SC_Notice v-if="loading" role="status"
      ><span class="visually-hidden">{{ t('profile.loadingProfile') }}</span
      ><OrbitSkeleton
    /></SC_Notice>
    <SC_Notice v-else-if="error" role="alert"
      >{{ error }}<OrbitButton @click="retry">{{ t('profile.tryAgain') }}</OrbitButton></SC_Notice
    >
    <SC_Profile v-else-if="profile" :key="userAddress">
      <ProfileBio
        :profile="profile"
        :pending="isOwnPendingProfile"
        @compose="command('compose')"
        @updated="onProfileEdited"
      />
      <SC_Notice v-if="isOwnPendingProfile" role="status"
        ><Clock3 /><strong>{{ t('profile.pendingTitle') }}</strong
        >{{ t('profile.pendingDescription') }}</SC_Notice
      >
      <SC_Stream v-else class="publications" id="profile-posts">
        <SC_Tabs :aria-label="t('profile.tabsLabel')" data-testid="profile-tabs">
          <router-link
            v-for="item in PROFILE_TABS"
            :key="item"
            :to="{ query: item === 'posts' ? {} : { tab: item } }"
            replace
            :aria-current-value="tab === item ? 'page' : 'false'"
          >
            {{ t('profile.tabs.' + item) }}
          </router-link>
        </SC_Tabs>
        <AuthorMedia
          v-if="tab !== 'posts'"
          :key="tab"
          :address="userAddress"
          :kind="tab === 'collections' ? 'posts' : tab"
          @filter="command('feed')"
          @login="login = true"
        />
        <AuthorPosts
          v-else
          :address="userAddress"
          :profile="profile"
          @profile-loaded="onProfileLoaded"
          @filter="command('feed')"
        />
      </SC_Stream>
    </SC_Profile>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
    <OrbitDialog v-model:open="login" :title="t('header.signIn')">
      <OrbitButton @click="command('signIn')">{{ t('header.signIn') }}</OrbitButton>
    </OrbitDialog>
  </OrbitShell>
</template>
