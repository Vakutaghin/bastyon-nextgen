<template>
  <SC_Activity
    v-if="shown"
    role="status"
    :title="label"
    :aria-label="label"
    data-testid="messenger-activity"
    :data-activity="shown"
  >
    <SC_ActivitySpinner aria-hidden="true" />
    <SC_ActivityText v-if="scope === 'list'">{{ label }}</SC_ActivityText>
  </SC_Activity>
</template>

<script setup lang="ts">
import { useMessengerActivity } from '@/features/messenger/list/use-messenger-activity'

// Значок «догружается» в шапке: у списка — с подписью, как «Обновление…» в
// Telegram, у открытого чата — только значок, подпись в подсказке.

import { SC_Activity, SC_ActivitySpinner, SC_ActivityText } from './styled'

const props = defineProps<{ scope: 'list' | 'chat' }>()

const { shown, label } = useMessengerActivity(props)
</script>
