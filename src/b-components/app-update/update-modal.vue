<template>
  <!-- Пока обновление ставится, окно не закрывается: иначе не видно, что происходит. -->
  <Modal
    :open="shouldPrompt"
    :title="t('update.title')"
    :footer="null"
    :width="480"
    :destroy-on-close="true"
    :closable="!installing"
    :mask-closable="!installing"
    :keyboard="!installing"
    @cancel="onLater"
    @update:open="onOpenChange"
  >
    <SC_Wrap v-if="available">
      <SC_Headline>{{ t('update.available', { version: available.tag }) }}</SC_Headline>
      <SC_Meta>{{ t('update.current', { version: currentVersion }) }}</SC_Meta>
      <SC_Meta v-if="publishedLabel">
        {{ t('update.published', { date: publishedLabel }) }}
      </SC_Meta>
      <template v-if="installing">
        <Progress :percent="progressPercent" :show-info="false" status="active" />
        <SC_Meta role="status">{{ progressLabel }}</SC_Meta>
      </template>
      <SC_Meta v-else>{{ hint }}</SC_Meta>

      <!-- Галка действует, когда окно закрывают: «Обновить» ставит версию и с ней. -->
      <SC_Footer>
        <Checkbox v-model:checked="skipThis" :disabled="installing">
          {{ t('update.skip') }}
        </Checkbox>
        <SC_Buttons>
          <SC_GhostButton type="button" :disabled="installing" @click="onLater">
            {{ skipThis ? t('common.close') : t('update.later') }}
          </SC_GhostButton>
          <SC_PrimaryButton
            v-if="installsItself"
            type="button"
            :disabled="installing"
            @click="onInstall"
          >
            {{ t('update.install') }}
          </SC_PrimaryButton>
          <SC_PrimaryButton v-else type="button" @click="onDownload">
            {{ t('update.download') }}
          </SC_PrimaryButton>
        </SC_Buttons>
      </SC_Footer>
    </SC_Wrap>
  </Modal>
</template>

<script setup lang="ts">
import Modal from '@/components/modal'
import Checkbox from '@/components/checkbox'
import Progress from '@/components/progress'
import {
  SC_Wrap,
  SC_Headline,
  SC_Meta,
  SC_Footer,
  SC_Buttons,
  SC_GhostButton,
  SC_PrimaryButton,
} from './update-modal.styled'
import { useUpdatePrompt } from '@/features/settings/use-update-prompt'
const {
  t,
  shouldPrompt,
  available,
  currentVersion,
  publishedLabel,
  installing,
  progressPercent,
  progressLabel,
  hint,
  skipThis,
  onLater,
  installsItself,
  onInstall,
  onDownload,
  onOpenChange,
} = useUpdatePrompt()
</script>
