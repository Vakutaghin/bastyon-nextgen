<script setup lang="ts">
import type { Dialog, Message } from '@/features/messenger/types'
import { useMessageHit } from '@/features/messenger/list/use-message-hit'
import AccountSummary from '../controls/account-summary.vue'
import { SC_Row } from './rows.styled'
const props = defineProps<{
  dialog: Dialog
  message: Message
  tokens: readonly string[]
}>()
const { when, sender, mediaMark, parts } = useMessageHit(props)
</script>
<template>
  <SC_Row>
    <button type="button" class="main hit" data-testid="chat-search-message">
      <AccountSummary
        :title="dialog.partner.name"
        :image="dialog.partner.avatar"
        :mark="dialog.partner.mark"
      >
        <template #badge
          ><time>{{ when }}</time></template
        >
        <template #detail
          ><small
            >{{ sender }} {{ mediaMark }}
            <template v-for="(p, i) in parts" :key="i"
              ><mark v-if="p.mark">{{ p.text }}</mark
              ><span v-else>{{ p.text }}</span></template
            ></small
          ></template
        >
      </AccountSummary>
    </button>
  </SC_Row>
</template>
