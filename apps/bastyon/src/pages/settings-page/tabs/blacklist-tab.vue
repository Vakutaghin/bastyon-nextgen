<template>
  <SC_Blacklist>
    <SC_BlacklistTitle
      >{{ t('settings.blacklist.title') }} <HelpLink topic="blocking"
    /></SC_BlacklistTitle>
    <SC_BlacklistLead>{{ t('settings.blacklist.lead') }}</SC_BlacklistLead>

    <SC_BlacklistState v-if="relations.isLoading && rows.length === 0">
      {{ t('settings.blacklist.loading') }}
    </SC_BlacklistState>

    <SC_BlacklistState v-else-if="rows.length === 0">
      {{ t('settings.blacklist.empty') }}
    </SC_BlacklistState>

    <SC_BlacklistList v-else>
      <SC_BlacklistRow v-for="row in rows" :key="row.address">
        <SC_BlacklistMain @click="goToProfile(row.address)">
          <SC_BlacklistAvatar>
            <img v-if="row.avatar" :src="row.avatar" :alt="row.name" />
            <span v-else>{{ row.name.charAt(0).toUpperCase() }}</span>
          </SC_BlacklistAvatar>
          <SC_BlacklistName>{{ row.name }}</SC_BlacklistName>
        </SC_BlacklistMain>

        <SC_UnblockBtn
          :disabled="relations.isPending(row.address)"
          @click="confirmUnblock(row.address)"
        >
          {{ t('comments.unblock') }}
        </SC_UnblockBtn>
      </SC_BlacklistRow>
    </SC_BlacklistList>
  </SC_Blacklist>
</template>

<script setup lang="ts">
import {
  SC_Blacklist,
  SC_BlacklistTitle,
  SC_BlacklistLead,
  SC_BlacklistList,
  SC_BlacklistRow,
  SC_BlacklistMain,
  SC_BlacklistAvatar,
  SC_BlacklistName,
  SC_UnblockBtn,
  SC_BlacklistState,
} from './blacklist-tab.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useBlacklistTab } from '@/features/settings/use-blacklist-tab'
const { t, relations, confirmUnblock, rows, goToProfile } = useBlacklistTab()
</script>
