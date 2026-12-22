<template>
  <Modal
    :open="reportStore.isOpen"
    :width="440"
    :centered="true"
    :closable="!sending"
    :mask-closable="!sending"
    @cancel="handleCancel"
  >
    <template #title>{{ title }} <HelpLink topic="reports" /></template>
    <SC_ModalBody>
      <SC_ReportBody>
        <!-- Жалобу сеть примет только от «акулы»: остальным — сразу, почему,
             и что можно сделать самому. -->
        <template v-if="canFlag === false">
          <SC_ReportIntro data-testid="report-shark-only">{{
            t('report.sharkOnly')
          }}</SC_ReportIntro>
          <SC_ReportIntro>{{ t('report.sharkOnlyHint') }}</SC_ReportIntro>
        </template>

        <SC_ReportIntro v-else>{{ t('report.intro') }}</SC_ReportIntro>

        <SC_ReasonList v-if="canFlag !== false">
          <SC_ReasonItem
            v-for="gid in REASON_GIDS"
            :key="gid"
            type="button"
            :active="selected === gid"
            :danger="gid === CSAM_GID"
            :disabled="sending"
            @click="selected = gid"
          >
            <SC_ReasonRadio :class="{ checked: selected === gid }" />
            <span>{{ t(`report.reason${gid}`) }}</span>
          </SC_ReasonItem>
        </SC_ReasonList>

        <SC_FieldError v-if="error">{{ error }}</SC_FieldError>
      </SC_ReportBody>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <template v-if="canFlag === false">
          <Button type="default" @click="handleCancel">{{ t('report.close') }}</Button>
          <Button v-if="canBlockAuthor" type="primary" danger @click="onBlockAuthor">
            {{ t('postCard.blockAuthor') }}
          </Button>
        </template>
        <template v-else>
          <Button type="default" :disabled="sending" @click="handleCancel">
            {{ t('report.cancel') }}
          </Button>
          <Button
            type="primary"
            danger
            :loading="sending || canFlag === undefined"
            :disabled="!canSend"
            @click="onSubmit"
          >
            {{ t('report.submit') }}
          </Button>
        </template>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Button from '@/components/button'
import { useReport, REASON_GIDS, CSAM_GID } from '@/features/posts/use-report'
import Modal, { SC_ModalBody, SC_ModalActions } from '@/components/modal'
import {
  SC_ReportBody,
  SC_ReportIntro,
  SC_ReasonList,
  SC_ReasonItem,
  SC_ReasonRadio,
  SC_FieldError,
} from './report-modal.styled'
import HelpLink from '@/b-components/help/help-link.vue'

const { t } = useI18n()
const {
  title,
  selected,
  sending,
  error,
  canFlag,
  canBlockAuthor,
  canSend,
  onBlockAuthor,
  handleCancel,
  onSubmit,
  reportStore,
} = useReport()
</script>
