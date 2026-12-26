<template>
  <SC_VersionGroup>
    <SC_VersionBadge :class="{ compact }">
      <SC_VersionText v-if="!compact" :class="tone" aria-live="polite">
        {{ status || version }}
      </SC_VersionText>
      <SC_UpdateButton
        type="button"
        :class="tone"
        :title="buttonTitle"
        :aria-label="buttonTitle"
        :disabled="checking"
        @click="onCheck"
      >
        <CheckOutlined v-if="flash === 'upToDate'" />
        <ExclamationCircleOutlined v-else-if="flash === 'failed'" />
        <DownloadOutlined v-else-if="hasUpdate && !checking" />
        <SyncOutlined v-else :spin="checking" />
      </SC_UpdateButton>
    </SC_VersionBadge>
    <SC_VersionText v-if="!compact && downloadLabel">{{ downloadLabel }}</SC_VersionText>
  </SC_VersionGroup>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useVersionBadge } from '@/composables/use-version-badge'
import {
  CheckOutlined,
  DownloadOutlined,
  ExclamationCircleOutlined,
  SyncOutlined,
} from '@/components/icons'
import {
  SC_VersionGroup,
  SC_VersionBadge,
  SC_VersionText,
  SC_UpdateButton,
} from './app-version-badge.styled'

const props = withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })

const { t } = useI18n()
const { version, status, checking, tone, flash, hasUpdate, onCheck, downloadLabel } =
  useVersionBadge()
// В свёрнутой панели подписи нет — номер версии уходит в подсказку кнопки.
const buttonTitle = computed<string>(() => {
  const action = status.value || t('update.checkUpdates')
  return props.compact ? `${version} · ${action}` : action
})
</script>
