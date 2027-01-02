<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { FileText } from '@lucide/vue'
import { CONSENT_ITEMS, useSupportReport } from '@/features/messenger/room/use-support-report'
import { copyMatrixDiagnostic } from '@/features/messenger/list/copy-matrix-diagnostic'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Report } from './support-report.styled'

const props = defineProps<{ chatId: string }>()
const { t } = useI18n()
const { open, sending, checking, report, openConsent, checkNetwork, close, send } =
  useSupportReport(() => props.chatId)
</script>
<template>
  <OrbitButton
    variant="soft"
    aria-haspopup="dialog"
    :aria-label="t('messenger.supportReport.barLabel')"
    :title="t('messenger.supportReport.barHint')"
    @click="openConsent"
  >
    <FileText :size="17" />
    {{ t('messenger.supportReport.barLabel') }}
  </OrbitButton>
  <OrbitDialog
    placement="form"
    :open="open"
    :persistent="sending"
    :title="t('messenger.supportReport.consentTitle')"
    @update:open="close"
  >
    <SC_Report>
      <p>{{ t('messenger.supportReport.consentLead') }}</p>
      <ul>
        <li v-for="key in CONSENT_ITEMS" :key="key">
          {{ t(`messenger.supportReport.consentItems.${key}`) }}
        </li>
      </ul>
      <p>{{ t('messenger.supportReport.consentNever') }}</p>
      <p>{{ t('messenger.supportReport.probeNote') }}</p>
      <OrbitButton
        variant="soft"
        :busy="checking"
        :disabled="!report || sending || checking"
        @click="checkNetwork"
        >{{ t('messenger.supportReport.probe') }}</OrbitButton
      >
      <template v-if="report">
        <strong>{{ t('messenger.supportReport.consentPreview') }} {{ report.file.name }}</strong>
        <pre tabindex="0" :aria-label="t('messenger.supportReport.title')">{{ report.json }}</pre>
        <OrbitButton variant="soft" @click="copyMatrixDiagnostic(report.json)">{{
          t('messenger.supportReport.copy')
        }}</OrbitButton>
      </template>
      <p v-else role="status">{{ t('a11y.loading') }}</p>
    </SC_Report>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="close">{{
        t('messenger.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="sending" :disabled="!report || checking" @click="send">{{
        t('messenger.supportReport.send')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
