<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { Plus, X, CircleHelp } from '@lucide/vue'
import { MAX_POLL_OPTIONS } from '@/features/posts/composer-constants'
import type { PostComposer } from '@/features/posts/composer/use-post-composer'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{ editor: PostComposer }>()
const {
  pollTitle,
  pollOptions,
  submitting,
  setPollOption,
  removePollOption,
  addPollOption,
  togglePoll,
} = props.editor
const { t } = useI18n()
</script>
<template>
  <div class="box">
    <div class="row">
      <input
        v-model="pollTitle"
        :placeholder="t('postComposer.pollQuestion')"
        :aria-label="t('postComposer.pollQuestion')"
        :disabled="submitting"
      />
      <OrbitButton
        variant="ghost"
        :icon-label="t('postComposer.pollRemove')"
        :disabled="submitting"
        @click="togglePoll(false)"
        ><X :size="18"
      /></OrbitButton>
    </div>
    <div class="row" v-for="(item, i) in pollOptions" :key="i">
      <input
        :value="item"
        :placeholder="t('postComposer.pollOption', { n: i + 1 })"
        :aria-label="t('postComposer.pollOption', { n: i + 1 })"
        :disabled="submitting"
        @input="setPollOption(i, ($event.target as HTMLInputElement).value)"
      />
      <OrbitButton
        v-if="pollOptions.length > 2"
        variant="ghost"
        :icon-label="t('postComposer.pollRemoveOption')"
        :disabled="submitting"
        @click="removePollOption(i)"
        ><X :size="16"
      /></OrbitButton>
    </div>
    <div class="row">
      <OrbitButton
        variant="ghost"
        :disabled="submitting || pollOptions.length >= MAX_POLL_OPTIONS"
        @click="addPollOption"
        ><Plus :size="17" />{{ t('postComposer.pollAddOption') }}</OrbitButton
      >
      <TopicLink class="help" topic="polls" :aria-label="t('help.contextLink')"
        ><CircleHelp :size="17"
      /></TopicLink>
    </div>
  </div>
</template>
