<template>
  <SC_ProfileWork class="adj">
    <SC_ProfilePage>
      <h1 class="visually-hidden">
        {{ profile?.name || ($route.params.userName as string) || t('profile.title') }}
      </h1>
      <ProfileCover :profile="profile" />

      <SC_ProfileContentWrapper>
        <!-- Профиль не загрузился — без колонки: в ней крутился бы вечный спиннер. -->
        <ProfileSidebar v-if="!error" :profile="profile" @profile-updated="onProfileEdited" />

        <SC_ProfileMainContent>
          <!-- На телефоне боковой колонки нет: главное из неё — над постами,
               остальное — в «Подробнее». -->
          <ProfileMobileHeader
            v-if="profile && !loading && !error"
            :profile="profile"
            @profile-updated="onProfileEdited"
          />
          <SC_LoadingProfile v-if="loading">
            <Spin :tip="t('profile.loadingProfile')">
              <template #indicator>
                <LoadingOutlined class="loading-icon" spin />
              </template>
            </Spin>
          </SC_LoadingProfile>

          <SC_ErrorProfile v-else-if="error" role="alert">
            <span>{{ error }}</span>
            <Button type="primary" @click="retry">{{ t('profile.tryAgain') }}</Button>
          </SC_ErrorProfile>

          <SC_PendingProfile v-else-if="isOwnPendingProfile">
            <div class="pending-icon">
              <ClockCircleOutlined />
            </div>
            <div class="pending-title">{{ t('profile.pendingTitle') }}</div>
            <div>
              {{ t('profile.pendingDescription') }}
            </div>
          </SC_PendingProfile>

          <div v-else-if="userAddress">
            <ProfileTabs :active="profileTab" />

            <ProfileMediaTab
              v-if="profileTab !== 'posts'"
              :key="`${userAddress}-${profileTab}`"
              :address="userAddress"
              :kind="profileTab === 'collections' ? 'posts' : profileTab"
            />

            <SC_ProfileCreatePost v-if="isOwnProfile && profileTab === 'posts'">
              <Button type="primary" @click="openComposer">
                <template #icon>
                  <PlusOutlined />
                </template>
                {{ t('postCard.createPost') }}
              </Button>
            </SC_ProfileCreatePost>

            <ProfileFeed
              v-if="profileTab === 'posts'"
              :address="userAddress"
              :profile="profile"
              :lang="''"
              @profile-loaded="onProfileLoaded"
            />
          </div>
        </SC_ProfileMainContent>
      </SC_ProfileContentWrapper>
    </SC_ProfilePage>
  </SC_ProfileWork>
</template>

<script setup lang="ts">
import { useProfileChatLink } from '@/features/messenger/room/use-profile-chat-link'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { LoadingOutlined, ClockCircleOutlined, PlusOutlined } from '@/components/icons'
import { useModalStore } from '@/stores'
import { useProfileTab } from '@/features/profile/use-profile-tabs'
import { useProfilePage } from '@/features/profile/use-profile-page'
import Button from '@/components/button/button.vue'
import ProfileCover from '@/b-components/profile/profile-cover/profile-cover.vue'
import ProfileSidebar from '@/b-components/profile/profile-sidebar/profile-sidebar.vue'
import ProfileFeed from '@/b-components/profile/profile-feed/profile-feed.vue'
import ProfileMobileHeader from '@/b-components/profile/profile-mobile-header/profile-mobile-header.vue'
import ProfileTabs from '@/b-components/profile/profile-tabs/profile-tabs.vue'
import ProfileMediaTab from '@/b-components/profile/profile-media-tab/profile-media-tab.vue'
import Spin from '@/components/spin/spin.vue'
import {
  SC_ProfileWork,
  SC_ProfileMainContent,
  SC_ProfilePage,
  SC_ProfileContentWrapper,
  SC_LoadingProfile,
  SC_ErrorProfile,
  SC_PendingProfile,
  SC_ProfileCreatePost,
} from './profile-page.styled'
import { isMobile } from '@mobile/utils/platform'

const router = useRouter()
const { t } = useI18n()
const modalStore = useModalStore()
const {
  profile,
  userAddress,
  loading,
  error,
  isOwnProfile,
  isOwnPendingProfile,
  onProfileLoaded,
  onProfileEdited,
  retry,
} = useProfilePage()
const profileTab = useProfileTab()

// Редактор поста — как у кнопки над лентой: на телефоне отдельная страница
// /compose во весь экран, на компьютере окно поверх страницы.
function openComposer(): void {
  if (isMobile()) {
    void router.push({ name: 'compose' })
    return
  }
  modalStore.openPostComposerModal()
}

useProfileChatLink(profile)
</script>
