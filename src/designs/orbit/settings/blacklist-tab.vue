<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import HelpLink from '../help/topic-link.vue'
import { useBlacklistTab } from '@/features/settings/use-blacklist-tab'
const { t, relations, confirmUnblock, rows, goToProfile } = useBlacklistTab(useQuestion())
</script>

<template>
  <div>
    <h2>{{ t('settings.blacklist.title') }} <HelpLink topic="blocking" /></h2>
    <p>{{ t('settings.blacklist.lead') }}</p>

    <p v-if="relations.isLoading && rows.length === 0">
      {{ t('settings.blacklist.loading') }}
    </p>

    <p v-else-if="rows.length === 0">
      {{ t('settings.blacklist.empty') }}
    </p>

    <div v-else>
      <div class="row" v-for="row in rows" :key="row.address">
        <button class="person" @click="goToProfile(row.address)">
          <span class="avatar">
            <img v-if="row.avatar" :src="row.avatar" :alt="row.name" />
            <span v-else>{{ row.name.charAt(0).toUpperCase() }}</span>
          </span>
          <strong>{{ row.name }}</strong>
        </button>

        <OrbitButton
          variant="soft"
          :disabled="relations.isPending(row.address)"
          @click="confirmUnblock(row.address)"
        >
          {{ t('comments.unblock') }}
        </OrbitButton>
      </div>
    </div>
  </div>
</template>
