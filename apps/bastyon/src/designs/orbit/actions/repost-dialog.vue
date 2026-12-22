<script setup lang="ts">
import { SlidersHorizontal } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useRepost } from './use-repost'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Actions } from './styled'
const props = defineProps<{ id: string; author: string; preview: string }>()
const emit = defineEmits<{ close: []; expand: [text: string] }>()
const { t } = useI18n()
const { text, sending, error, invalid, publish } = useRepost(props.id, () => emit('close'))
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('postComposer.repostTitle')"
    :persistent="sending"
    @update:open="emit('close')"
  >
    <SC_Actions>
      <strong>{{ author }}</strong>
      <p>{{ preview }}</p>
      <textarea
        rows="4"
        v-model="text"
        :disabled="sending"
        :aria-label="t('postComposer.repostPlaceholder')"
        :placeholder="t('postComposer.repostPlaceholder')"
      />
      <p role="alert" v-if="invalid || error">
        {{ invalid ? t('postMsg.validation.' + invalid) : error }}
      </p>
      <OrbitButton variant="soft" :disabled="sending" @click="emit('expand', text)"
        ><SlidersHorizontal :size="18" />{{ t('routes.settings') }}</OrbitButton
      >
    </SC_Actions>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="sending" @click="emit('close')">{{
        t('commentsMsg.cancel')
      }}</OrbitButton>
      <OrbitButton :busy="sending" :disabled="!!invalid" @click="publish">{{
        t('postComposer.repostPublish')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
