<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { CircleHelp, X } from '@lucide/vue'
import { SUPPORTED_LOCALES, LOCALE_NAMES } from '@/i18n'
import type { PostComposer } from '@/features/posts/composer/use-post-composer'
import { VISIBILITY_LABELS } from '@/features/posts/composer/post-settings-summary'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{
  editor: Pick<
    PostComposer,
    | 'language'
    | 'effectiveVisibility'
    | 'visibility'
    | 'isTrial'
    | 'paidVisibilityAvailable'
    | 'scheduledTime'
    | 'setScheduledTime'
    | 'submitting'
  >
}>()
const { t } = useI18n()
const {
  language,
  effectiveVisibility,
  visibility,
  isTrial,
  paidVisibilityAvailable,
  scheduledTime,
  setScheduledTime,
  submitting,
} = props.editor
function localDate(ms: number) {
  const date = new Date(ms)
  return new Date(ms - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
function setTime(event: Event) {
  const value = (event.target as HTMLInputElement).value
  setScheduledTime(value ? Math.floor(new Date(value).getTime() / 1000) : 0)
}
</script>
<template>
  <div class="box">
    <div class="prefs">
      <label
        >{{ t('postComposer.visibility') }}
        <select
          :value="effectiveVisibility"
          :disabled="submitting || isTrial"
          @change="visibility = ($event.target as HTMLSelectElement).value"
        >
          <template v-for="(key, code) in VISIBILITY_LABELS" :key="code">
            <option
              v-if="code !== '3' || paidVisibilityAvailable || visibility === '3'"
              :value="code"
            >
              {{ t(key) }}
            </option>
          </template>
        </select></label
      >
      <label
        >{{ t('postComposer.language')
        }}<select v-model="language" :disabled="submitting">
          <option v-for="code in SUPPORTED_LOCALES" :key="code" :value="code">
            {{ LOCALE_NAMES[code] }}
          </option>
        </select></label
      >
    </div>
    <small v-if="isTrial">{{ t('postComposer.trialVisibilityHint') }}</small>
    <div class="row">
      <label
        >{{ t('postComposer.schedule')
        }}<input
          type="datetime-local"
          :min="localDate(Date.now() + 60000)"
          :value="scheduledTime > 1 ? localDate(scheduledTime * 1000) : ''"
          :disabled="submitting"
          @change="setTime"
      /></label>
      <OrbitButton
        v-if="scheduledTime"
        variant="ghost"
        :icon-label="t('a11y.clear')"
        :disabled="submitting"
        @click="setScheduledTime(0)"
        ><X :size="17"
      /></OrbitButton>
      <TopicLink class="help" topic="post-settings" :aria-label="t('help.contextLink')"
        ><CircleHelp :size="17"
      /></TopicLink>
    </div>
    <small v-if="scheduledTime">{{ t('postComposer.scheduleHint') }}</small>
  </div>
</template>
