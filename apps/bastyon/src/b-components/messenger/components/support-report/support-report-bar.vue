<template>
  <SC_SupportBar
    type="button"
    :aria-haspopup="'dialog'"
    :aria-label="t('messenger.supportReport.barLabel')"
    :title="t('messenger.supportReport.barLabel')"
    @click="openConsent"
  >
    <SC_ReportIcon aria-hidden="true"><FileTextOutlined /></SC_ReportIcon>
    <SC_SupportBarText>
      <SC_SupportBarTitle>{{ t('messenger.supportReport.title') }}</SC_SupportBarTitle>
      <SC_SupportBarHint>{{ t('messenger.supportReport.barHint') }}</SC_SupportBarHint>
    </SC_SupportBarText>
    <SC_SupportBarAction aria-hidden="true">
      {{ t('messenger.supportReport.barAction') }}
    </SC_SupportBarAction>
  </SC_SupportBar>

  <!-- Над виджетом чата (2500), как окна чаевых и жалобы. -->
  <Modal
    :open="open"
    :width="520"
    :centered="true"
    :closable="!sending"
    :mask-closable="!sending"
    :title="t('messenger.supportReport.consentTitle')"
    @cancel="close"
  >
    <SC_ModalBody>
      <SC_ConsentText>
        <p>{{ t('messenger.supportReport.consentLead') }}</p>
        <ul>
          <li v-for="key in CONSENT_ITEMS" :key="key">
            {{ t(`messenger.supportReport.consentItems.${key}`) }}
          </li>
        </ul>
        <SC_ConsentNote>{{ t('messenger.supportReport.consentNever') }}</SC_ConsentNote>
        <SC_ConsentPreviewLabel>
          {{ t('messenger.supportReport.consentPreview') }}
          {{ report?.file.name }}
        </SC_ConsentPreviewLabel>
        <SupportReportBox v-if="report" :body="report.json" tall />
        <Spin v-else />
      </SC_ConsentText>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <Button :disabled="sending" @click="close">{{ t('messenger.cancel') }}</Button>
        <Button type="primary" :loading="sending" :disabled="!report || sending" @click="send">
          {{ t('messenger.supportReport.send') }}
        </Button>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Spin from '@/components/spin'
import Button from '@/components/button'
import { FileTextOutlined } from '@/components/icons'
import Modal, { SC_ModalActions, SC_ModalBody } from '@/components/modal'
import { CONSENT_ITEMS, useSupportReport } from '@/features/messenger/room/use-support-report'
import SupportReportBox from './support-report-box.vue'
import {
  SC_SupportBar,
  SC_ReportIcon,
  SC_SupportBarText,
  SC_SupportBarTitle,
  SC_SupportBarHint,
  SC_SupportBarAction,
  SC_ConsentText,
  SC_ConsentNote,
  SC_ConsentPreviewLabel,
} from './styled'

const props = defineProps<{ chatId: string }>()
const { t } = useI18n()
const { open, sending, report, openConsent, close, send } = useSupportReport(() => props.chatId)
</script>
