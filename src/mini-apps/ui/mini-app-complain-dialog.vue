<template>
  <!-- Жалоба на содержимое мини-приложения (complain): причины — как у прежнего
       клиента, запись уходит команде Pocketnet без адреса пользователя.
       Монтируется только на время запроса (src.vue, v-if). -->
  <Modal
    :open="true"
    :width="440"
    centered
    :closable="!sending"
    :mask-closable="!sending"
    @cancel="close"
  >
    <template #title>
      {{ t('miniapps.complainTitle', { name: request?.appName ?? '' }) }}
      <HelpLink topic="reports#mini-apps" />
    </template>
    <SC_ModalBody>
      <SC_ReportBody>
        <SC_ReportIntro>{{ t('miniapps.complainIntro') }}</SC_ReportIntro>
        <SC_ReasonList role="radiogroup">
          <SC_ReasonItem
            v-for="id in REASONS"
            :key="id"
            type="button"
            role="radio"
            :aria-checked="selected === id"
            :active="selected === id"
            :danger="id === CSAM"
            :disabled="sending"
            @click="selected = id"
          >
            <SC_ReasonRadio :class="{ checked: selected === id }" />
            <span>{{ t(`report.reason${id}`) }}</span>
          </SC_ReasonItem>
        </SC_ReasonList>
        <SC_FieldError v-if="error" role="alert">{{ error }}</SC_FieldError>
      </SC_ReportBody>
    </SC_ModalBody>

    <template #footer>
      <SC_ModalActions>
        <Button :disabled="sending" @click="close">{{ t('report.cancel') }}</Button>
        <Button
          type="primary"
          danger
          :loading="sending"
          :disabled="selected === null"
          @click="send"
        >
          {{ t('report.submit') }}
        </Button>
      </SC_ModalActions>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import Button from '@/components/button'
import Modal, { SC_ModalActions, SC_ModalBody } from '@/components/modal'
import {
  SC_FieldError,
  SC_ReasonItem,
  SC_ReasonList,
  SC_ReasonRadio,
  SC_ReportBody,
  SC_ReportIntro,
} from '@/b-components/report/report-modal.styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { useMiniAppComplainDialog } from '@/features/mini-apps/use-mini-app-complain-dialog'
const { REASONS, CSAM, t, request, selected, sending, error, send, close } =
  useMiniAppComplainDialog()
</script>
