<template>
  <!-- «Поделиться профилем»: кнопку передаёт шапка (у боковой панели и у
       телефона она своя), меню одно. -->
  <Dropdown v-model:open="open" :trigger="['click']" placement="bottomRight">
    <slot />
    <template #overlay>
      <Menu :items="items" data-testid="profile-share-menu" @click="onMenu" />
    </template>
  </Dropdown>
</template>

<script setup lang="ts">
import { computed, h, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Dropdown from '@/components/dropdown'
import Menu from '@/components/menu'
import type { MenuItem } from '@/components/menu'
import { CopyOutlined, SendOutlined, ShareAltOutlined } from '@/components/icons'
import { useProfileShare } from '@/features/profile/use-profile-share'
const props = defineProps<{
  address: string
  /** Ник: ссылка для копирования — по нему; в чат — по адресу, ник можно сменить. */
  name?: string
}>()

const { t } = useI18n()
const { canShareToChat, canNativeShare, share } = useProfileShare(props)
const open = ref(false)
type MenuItems = MenuItem[]

const items = computed<MenuItems>(() => [
  ...(canShareToChat.value
    ? [{ key: 'chat', label: t('shareToChat.action'), icon: () => h(SendOutlined) }]
    : []),
  { key: 'copy', label: t('profile.copyLink'), icon: () => h(CopyOutlined) },
  ...(canNativeShare
    ? [{ key: 'native', label: t('postCard.shareVia'), icon: () => h(ShareAltOutlined) }]
    : []),
])

async function onMenu({ key }: { key: string | number }): Promise<void> {
  open.value = false
  await share(key)
}
</script>
