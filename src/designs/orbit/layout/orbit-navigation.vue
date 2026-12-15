<script setup lang="ts">
import { reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw } from '@lucide/vue'
import type { Action, Command, ShellState } from './navigation'
import { SC_Links } from './navigation.styled'

defineProps<{ groups: Action[][]; state: ShellState; slim?: boolean }>()
const emit = defineEmits<{ select: [id: Command] }>()
const { t, locale } = useI18n()
const failedImages = reactive(new Set<string>())
</script>

<template>
  <SC_Links :aria-label="t('sidebar.navigation')" :data-slim="slim || undefined">
    <div v-for="(group, index) in groups" :key="index">
      <button
        v-for="item in group"
        :key="item.id"
        type="button"
        :title="item.label"
        :aria-label="item.label"
        :aria-current="state.active === item.id ? 'page' : undefined"
        @click="emit('select', item.id)"
      >
        <img
          v-if="item.image && !failedImages.has(item.image)"
          :src="item.image"
          alt=""
          width="21"
          height="21"
          @error="failedImages.add(item.image)"
        />
        <component :is="item.icon" v-else :size="20" aria-hidden="true" />
        <span v-if="!slim">{{ item.label }}</span>
        <b v-if="item.badge && !slim">{{ item.badge }}</b>
      </button>
    </div>
    <footer v-if="state.version && !slim">
      <button type="button" :title="t('update.checkUpdates')" @click="emit('select', 'update')">
        v{{ state.version }} <RefreshCw :size="14" aria-hidden="true" />
      </button>
      <small v-if="state.downloads != null">{{
        t(
          'update.downloads',
          { formatted: state.downloads.toLocaleString(locale) },
          state.downloads
        )
      }}</small>
    </footer>
  </SC_Links>
</template>
