<template>
  <SC_TopWork>
    <SC_TopPage>
      <SC_TopTitle>{{ t('topAccounts.title') }}</SC_TopTitle>
      <SC_TopNote>{{ t('topAccounts.note', { n: TOP_SIZE }) }}</SC_TopNote>

      <SC_TopStatus v-if="store.status === 'error'" role="alert">
        {{ t('topAccounts.failed') }}
        <Button @click="store.load(true)">{{ t('topAccounts.retry') }}</Button>
      </SC_TopStatus>

      <template v-else-if="store.status !== 'ready'">
        <SC_TopStatus role="status">{{ t('topAccounts.loading') }}</SC_TopStatus>
        <SC_TopList aria-hidden="true">
          <SC_TopItem v-for="i in 8" :key="i">
            <SC_TopRowStatic>
              <SC_Rank>{{ i }}</SC_Rank>
              <Skeleton :width="40" :height="40" radius="50%" />
              <SC_Who>
                <Skeleton :width="140" :height="14" />
                <Skeleton :width="200" :height="10" />
              </SC_Who>
              <SC_Metric><Skeleton :width="70" :height="14" /></SC_Metric>
            </SC_TopRowStatic>
          </SC_TopItem>
        </SC_TopList>
      </template>

      <template v-else>
        <SC_TopFilter>
          <Input
            v-model:value="query"
            allow-clear
            :placeholder="t('topAccounts.filter')"
            :aria-label="t('topAccounts.filter')"
          >
            <template #prefix><SearchOutlined /></template>
          </Input>
          <SC_FilterHint v-if="namesPending" role="status">
            {{ t('topAccounts.filterLoadingNames') }}
          </SC_FilterHint>
          <SC_TopStatus v-if="namesFailed" role="alert">
            {{ t('profile.loadFailed') }}
            <Button @click="retryNames">{{ t('topAccounts.retry') }}</Button>
          </SC_TopStatus>
        </SC_TopFilter>

        <SC_TopStatus
          v-if="filtering && found.length === 0 && !namesPending && !namesFailed"
          role="status"
        >
          {{ t('topAccounts.filterEmpty') }}
        </SC_TopStatus>

        <SC_TopList v-if="shown.length" data-testid="top-accounts">
          <SC_TopItem
            v-for="{ entry, rank } in shown"
            :key="entry.address"
            :class="{ me: entry.address === myAddress }"
          >
            <router-link v-slot="{ href, navigate }" :to="profilePath(entry.address)" custom>
              <SC_TopRow :href="href" @click="navigate">
                <SC_Rank :class="{ podium: rank <= 3 }">{{ rank }}</SC_Rank>
                <Avatar
                  :src="avatarOf(entry.address)"
                  :alt="nameOf(entry.address)"
                  :fallback-text="nameOf(entry.address)"
                  :size="40"
                  :mark="markOf(entry.address)"
                />
                <SC_Who>
                  <SC_Name>
                    <Skeleton
                      v-if="namesLoading && !store.profiles[entry.address]"
                      :width="140"
                      :height="14"
                    />
                    <span v-else class="name-text">{{ nameOf(entry.address) }}</span>
                    <SC_You v-if="entry.address === myAddress">{{ t('topAccounts.you') }}</SC_You>
                  </SC_Name>
                  <SC_Meta>{{ metaOf(entry.address) }}</SC_Meta>
                </SC_Who>
                <SC_Metric>
                  <span class="metric-value">{{ formatTopReputation(entry.reputation) }}</span>
                  <span class="metric-label">{{ t('topAccounts.reputation') }}</span>
                </SC_Metric>
              </SC_TopRow>
            </router-link>

            <!-- Подписка — рядом со ссылкой на профиль, а не в ней: кнопка в
                 ссылке и открывала бы профиль. -->
            <SC_FollowCell v-if="canFollow(entry.address)">
              <SC_FollowButton
                v-if="relations.isBlocked(entry.address)"
                type="button"
                class="subscribed"
                :disabled="relations.isPending(entry.address)"
                :aria-label="t('comments.unblock')"
                :title="t('comments.unblock')"
                @click="confirmUnblock(entry.address)"
              >
                <LoadingOutlined v-if="relations.isPending(entry.address)" spin />
                <span class="label">{{ t('comments.unblock') }}</span>
              </SC_FollowButton>
              <SC_FollowButton
                v-else
                type="button"
                :class="{
                  subscribed:
                    relations.isSubscribed(entry.address) ||
                    !relations.isSubscriptionKnown(entry.address),
                }"
                :disabled="followBusy(entry.address)"
                :aria-label="followLabel(entry.address)"
                :title="followLabel(entry.address)"
                data-testid="top-follow"
                @click="toggleFollow(entry.address)"
              >
                <LoadingOutlined v-if="followBusy(entry.address)" spin />
                <CheckOutlined v-else-if="relations.isSubscribed(entry.address)" />
                <PlusOutlined v-else />
                <span class="label">{{ followLabel(entry.address) }}</span>
              </SC_FollowButton>
            </SC_FollowCell>
          </SC_TopItem>
          <SC_Sentinel v-if="shown.length < found.length" :ref="setSentinel" aria-hidden="true" />
        </SC_TopList>
      </template>
    </SC_TopPage>
  </SC_TopWork>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Input from '@/components/input'
import Button from '@/components/button'
import { CheckOutlined, LoadingOutlined, PlusOutlined, SearchOutlined } from '@/components/icons'
import Avatar from '@/components/avatar/avatar.vue'
import Skeleton from '@/components/skeleton/skeleton.vue'
import { useTopAccounts } from '@/features/top-accounts/use-top-accounts'
import { TOP_SIZE } from '@/services/top-accounts'
import { formatTopReputation } from '@/helpers/common/top-format'
import {
  SC_FilterHint,
  SC_FollowButton,
  SC_FollowCell,
  SC_Meta,
  SC_Metric,
  SC_Name,
  SC_Rank,
  SC_Sentinel,
  SC_TopFilter,
  SC_TopItem,
  SC_TopList,
  SC_TopNote,
  SC_TopPage,
  SC_TopRow,
  SC_TopRowStatic,
  SC_TopStatus,
  SC_TopTitle,
  SC_TopWork,
  SC_Who,
  SC_You,
} from './top-accounts-page.styled'

const { t } = useI18n()
const {
  store,
  relations,
  myAddress,
  toggleFollow,
  confirmUnblock,
  query,
  filtering,
  found,
  shown,
  namesLoading,
  namesPending,
  namesFailed,
  retryNames,
  setSentinel,
  canFollow,
  followBusy,
  followLabel,
  nameOf,
  markOf,
  avatarOf,
  profilePath,
  metaOf,
} = useTopAccounts()
</script>
