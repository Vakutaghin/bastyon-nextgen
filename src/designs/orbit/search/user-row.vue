<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import { userMarkOf } from '@/services/user-marks'
import { searchUserReputation } from '@/features/search/search-user-reputation'
import type { SearchUserResult } from '@/types/rpc-responses/search-users'
import SearchRow from './search-row.vue'
const props = defineProps<{ user: SearchUserResult }>()
const { t } = useI18n()
const reputation = computed(() => searchUserReputation(props.user))
const avatar = computed(() => resolveAvatarUrl(props.user as unknown as Record<string, unknown>))
</script>
<template>
  <SearchRow
    :title="user.name || user.address"
    :image="avatar"
    :mark="userMarkOf(user.address, user)"
    :detail="reputation === null ? undefined : t('search.reputation', { n: reputation })"
  />
</template>
