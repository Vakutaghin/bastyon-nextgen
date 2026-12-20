<script setup lang="ts">
import { formatTopReputation } from '@/helpers/common/top-format'
import TopicLink from '../help/topic-link.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { useAuthStore } from '@/blockchain'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import {
  useFollowersList,
  normalizeRelationQuery,
  relationSortOrder as sort,
  RELATION_SORTS,
  type RelationListType,
} from '@/composables/use-followers-list'
import { useRelationActions } from '@/composables/use-relation-actions'
import { useUserRelationsStore } from '@/stores/user-relations-store'
import type { DialogOptions } from '@/services/dialog-types'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import Confirmation from '../actions/confirmation.vue'
import { SC_Actions } from '../actions/styled'
import { SC_People } from './styled'
const props = defineProps<{ address: string; kind: RelationListType; hidden: readonly string[] }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const relations = useUserRelationsStore()
const { mediaBlocked } = useTorMedia()
const question = shallowRef<DialogOptions>()
const { toggleFollow, confirmUnblock } = useRelationActions((options) => {
  question.value = options
})
const query = ref('')
const searching = computed(() => !!normalizeRelationQuery(query.value))
const limit = ref(50)
watch([query, sort], () => {
  limit.value = 50
})
const { rows, totalCount, matchCount, hasMore, isLoading, namesLoading, error, retry } =
  useFollowersList(
    () => props.address,
    () => props.kind,
    limit,
    () => true,
    () => props.hidden,
    sort,
    query
  )
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t(kind === 'followers' ? 'relations.followersTitle' : 'relations.followingTitle')"
    @update:open="$emit('close')"
  >
    <SC_Actions>
      <template v-if="totalCount > 1 || searching">
        <OrbitField
          v-model="query"
          hide-label
          :label="t('relations.search')"
          :placeholder="t('relations.search')"
          data-testid="relations-search"
        >
          <template #suffix
            ><OrbitButton
              v-if="query"
              variant="ghost"
              :icon-label="t('a11y.clear')"
              @click="query = ''"
              ><X :size="16" /></OrbitButton
          ></template>
        </OrbitField>
        <div class="presets" role="group" :aria-label="t('relations.sortLabel')">
          <OrbitButton
            v-for="order in RELATION_SORTS"
            :key="order"
            :variant="sort === order ? 'soft' : 'ghost'"
            :aria-pressed="sort === order"
            @click="sort = order"
            >{{ t(`relations.sort_${order}`) }}</OrbitButton
          >
        </div>
        <small v-if="searching" role="status">{{
          namesLoading
            ? t('relations.searchNamesLoading')
            : t('relations.searchFound', { n: matchCount }, matchCount)
        }}</small>
      </template>
      <p v-if="error" role="alert">
        {{ t('relations.error')
        }}<OrbitButton variant="soft" @click="retry()">{{ t('postCard.retry') }}</OrbitButton>
      </p>
      <p v-else-if="isLoading && !rows.length" role="status">{{ t('relations.loading') }}</p>
      <p v-else-if="!rows.length && !namesLoading">
        {{
          t(
            searching
              ? 'relations.searchEmpty'
              : kind === 'followers'
                ? 'relations.followersEmpty'
                : 'relations.followingEmpty'
          )
        }}
      </p>
      <SC_People v-for="row in rows" :key="row.address" data-testid="relations-row">
        <router-link
          class="line"
          :to="'/' + encodeURIComponent(row.address)"
          @click="row.address === address && $emit('close')"
        >
          <b
            >{{ row.name.charAt(0)
            }}<img
              v-if="!mediaBlocked && safeHttpImageUrl(row.avatar)"
              :src="safeHttpImageUrl(row.avatar) || undefined"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="($event.target as HTMLImageElement).hidden = true"
          /></b>
          <span
            >{{ row.name
            }}<small
              >{{ t('relations.reputation') }} {{ formatTopReputation(row.reputation) }}</small
            ></span
          ></router-link
        >
        <template v-if="auth.isUserAuthenticated && auth.getUserAddress !== row.address">
          <OrbitButton
            v-if="relations.isBlocked(row.address)"
            variant="soft"
            :busy="relations.isPending(row.address)"
            @click="confirmUnblock(row.address)"
            >{{ t('comments.unblock') }}</OrbitButton
          >
          <OrbitButton
            v-else
            :variant="relations.isSubscribed(row.address) ? 'soft' : 'primary'"
            :disabled="!relations.isSubscriptionKnown(row.address)"
            :busy="relations.isSubscribePending(row.address)"
            @click="toggleFollow(row.address)"
            >{{
              t(
                !relations.isSubscriptionKnown(row.address)
                  ? 'relations.loading'
                  : relations.isSubscribed(row.address)
                    ? 'subscriptions.subscribed'
                    : 'subscriptions.subscribe'
              )
            }}</OrbitButton
          >
        </template>
      </SC_People>
      <OrbitButton v-if="hasMore" variant="soft" @click="limit += 50">{{
        t('relations.loadMore')
      }}</OrbitButton>
      <TopicLink topic="subscriptions#lists">{{ t('profile.badgeMore') }}</TopicLink>
    </SC_Actions>
    <Confirmation v-if="question" :question="question" @close="question = undefined" />
  </OrbitDialog>
</template>
