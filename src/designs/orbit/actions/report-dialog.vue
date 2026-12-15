<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import type { DialogOptions } from '@/services/dialog-types'
import { useReport, REASON_GIDS, CSAM_GID } from '@/features/posts/use-report'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Actions } from './styled'
const emit = defineEmits<{ ask: [options: DialogOptions] }>()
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
} = useReport((options) => emit('ask', options))
</script>
<template>
  <OrbitDialog :open="true" :title="title" :persistent="sending" @update:open="handleCancel">
    <template #context><TopicLink topic="reports" /></template>
    <SC_Actions>
      <template v-if="canFlag === false"
        ><p>{{ t('report.sharkOnly') }}</p>
        <p>{{ t('report.sharkOnlyHint') }}</p></template
      >
      <template v-else>
        <p>{{ t('report.intro') }}</p>
        <label v-for="gid in REASON_GIDS" :key="gid" :class="{ danger: gid === CSAM_GID }"
          ><input
            type="radio"
            name="reason"
            v-model="selected"
            :value="gid"
            :disabled="sending"
          />{{ t(`report.reason${gid}`) }}</label
        >
        <p role="alert" v-if="error">{{ error }}</p>
      </template>
    </SC_Actions>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="handleCancel">{{
        t(canFlag === false ? 'report.close' : 'report.cancel')
      }}</OrbitButton>
      <OrbitButton
        v-if="canFlag !== false"
        variant="danger"
        :busy="sending || canFlag === undefined"
        :disabled="!canSend"
        @click="onSubmit"
        >{{ t('report.submit') }}</OrbitButton
      >
      <OrbitButton v-else-if="canBlockAuthor" variant="danger" @click="onBlockAuthor">{{
        t('postCard.blockAuthor')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
