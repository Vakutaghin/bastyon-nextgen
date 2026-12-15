<template>
  <SC_Footer>
    <SC_Hint v-if="hintText" :danger="showError || audioFailed">
      {{ hintText }}
    </SC_Hint>
    <SC_FooterActions>
      <!-- Пост ждёт загрузки видео — передумать можно до того, как он уйдёт. -->
      <Button v-if="waitingForVideo" type="text" @click="cancelWaiting">
        {{ t('postComposer.cancelWaiting') }}
      </Button>
      <!-- Черновик хранится целиком; «Очистить» стирает его вместе с формой. -->
      <Button v-else-if="canReset" type="text" :disabled="submitting" @click="confirmReset">
        {{ t('postComposer.reset') }}
      </Button>
      <Button
        type="primary"
        :loading="submitting || waitingForVideo"
        :disabled="!canPublish && !waitingForVideo"
        @click="publish"
      >
        {{ publishLabel }}
      </Button>
    </SC_FooterActions>
  </SC_Footer>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Button from '@/components/button'
import Modal from '@/components/modal'
import type { PostComposer } from '@/features/posts/composer/use-post-composer'
import { SC_Hint, SC_Footer, SC_FooterActions } from './post-composer.styled'

const props = defineProps<{ composer: PostComposer; hintText: string; showError: boolean }>()
const { t } = useI18n()
const {
  audioFailed,
  waitingForVideo,
  cancelWaiting,
  canReset,
  submitting,
  canPublish,
  publish,
  publishLabel,
  reset,
} = props.composer

function confirmReset(): void {
  Modal.confirm({
    title: t('postComposer.resetConfirmTitle'),
    content: t('postComposer.resetConfirmText'),
    okText: t('postComposer.reset'),
    danger: true,
    cancelText: t('common.cancel'),
    onOk: reset,
  })
}
</script>
