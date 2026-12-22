<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { UserPlus, ArrowUpRight, ChevronRight } from '@lucide/vue'
import { useAuthStore } from '@/blockchain'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import { useRelationActions } from '@/composables/use-relation-actions'
import { useRecommendedUsers } from '@/composables/use-recommended-users'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useTrendingTags } from '@/features/feed/use-trending-tags'
import { useFiltersStore } from '@/stores/filters-store'
import RecentComments from './recent-comments.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Panel, SC_Stack } from '../layout/panels.styled'
import { SC_Chips } from './styled'
const emit = defineEmits<{ dismiss: []; tags: []; top: []; filter: [] }>()
const { t } = useI18n()
const filters = useFiltersStore()
const { users, isLoading, showingTop, onTop } = useRecommendedUsers(8)
const auth = useAuthStore()
const relations = useUserRelationsStore()
const { toggleFollow } = useRelationActions()
function follow(address: string) {
  if (auth.isUserAuthenticated && !relations.isSubscribed(address)) void toggleFollow(address)
}
const { imageBlocked } = useTorMedia()
const authors = computed(() =>
  users.value.map((user) => ({
    ...user,
    avatar: imageBlocked.value ? null : safeHttpImageUrl(user.avatar),
  }))
)
function showTags() {
  emit('dismiss')
  emit('tags')
}
function filter(tag: string) {
  filters.toggleTag(tag)
  emit('dismiss')
  emit('filter')
}
const { tagsData, isLoading: loadingTags } = useTrendingTags()
</script>
<template>
  <SC_Stack>
    <SC_Panel v-if="!onTop || isLoading || authors.length">
      <h2 v-if="showingTop && (isLoading || authors.length)">
        <router-link class="ranking" :to="{ name: 'top-accounts' }" @click="emit('dismiss')">
          {{ t('sidebarData.tabs.topAccounts') }}<ArrowUpRight :size="19" />
        </router-link>
      </h2>
      <header v-else>
        <h2>{{ t('sidebar.recommendedUsers') }}</h2>
        <OrbitButton
          variant="ghost"
          v-if="!onTop"
          :icon-label="t('sidebarData.tabs.topAccounts')"
          @click="emit('top')"
          ><ArrowUpRight :size="19"
        /></OrbitButton>
      </header>
      <OrbitSkeleton v-if="isLoading" :rows="3" />
      <div class="suggestion" v-for="author in authors" :key="author.address">
        <router-link class="row" :to="'/' + encodeURIComponent(author.address)">
          <b
            ><img
              v-if="author.avatar"
              :src="author.avatar"
              loading="lazy"
              referrerpolicy="no-referrer"
              alt=""
            /><template v-else>{{ author.name.charAt(0) }}</template></b
          >
          <span
            >{{ author.name
            }}<small>{{
              t('sidebar.subscribersShort', { n: author.subscribersCount })
            }}</small></span
          >
        </router-link>
        <OrbitButton
          v-if="auth.isUserAuthenticated && relations.isSubscriptionKnown(author.address)"
          variant="soft"
          :icon-label="t('subscriptions.subscribe') + ' ' + author.name"
          :title="t('subscriptions.subscribe')"
          :busy="relations.isSubscribePending(author.address)"
          @click="follow(author.address)"
          ><UserPlus :size="17"
        /></OrbitButton>
      </div>
      <router-link
        v-if="!onTop && !authors.length && !isLoading"
        class="row"
        :to="{ name: 'top-accounts' }"
        @click="emit('dismiss')"
        >{{ t('sidebarData.tabs.topAccounts') }}<ChevronRight :size="17"
      /></router-link>
    </SC_Panel>
    <slot name="market" />
    <SC_Panel>
      <header>
        <h2>{{ t('sidebar.trendingTags') }}</h2>
        <OrbitButton variant="ghost" :icon-label="t('search.tabTags')" @click="showTags()"
          ><ArrowUpRight :size="19"
        /></OrbitButton>
      </header>
      <OrbitSkeleton v-if="loadingTags" :rows="2" />
      <SC_Chips v-else>
        <button
          v-for="tag in tagsData.slice(0, 12)"
          :key="tag.id"
          type="button"
          :aria-pressed="filters.selectedTags.includes(tag.name.toLowerCase())"
          @click="filter(tag.name)"
        >
          #{{ tag.name }}
        </button>
        <OrbitButton v-if="!tagsData.length" variant="soft" @click="showTags()">{{
          t('sidebar.addTags')
        }}</OrbitButton>
      </SC_Chips>
    </SC_Panel>
    <RecentComments @dismiss="emit('dismiss')" />
  </SC_Stack>
</template>
