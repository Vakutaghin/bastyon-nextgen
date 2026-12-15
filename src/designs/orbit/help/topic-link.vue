<script setup lang="ts">
import { CircleHelp } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useHelpStore } from '@/stores/help-store'
const props = defineProps<{ topic: string }>()
const { t } = useI18n()
const help = useHelpStore()
function open(e: MouseEvent) {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  help.openTopic(props.topic)
}
</script>
<template>
  <a
    data-help-link
    :class="{ topic: !$slots.default }"
    :href="$router.resolve('/help/' + topic).href"
    :aria-label="$slots.default ? undefined : t('help.contextLink')"
    :title="t('help.contextLink')"
    aria-haspopup="dialog"
    @click="open"
    ><slot><CircleHelp :size="18" /></slot
  ></a>
</template>
