<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Send, Share2 } from '@lucide/vue'
import { shareExplorerLink } from '@/features/explorer/share-explorer-link'
import { useShareToChat } from '@/composables/use-share-to-chat'
import { publicExplorerUrl, chatLinks, type ExplorerEntity } from '@/helpers/common/share-origin'
import OrbitButton from '../controls/orbit-button.vue'
defineProps<{ kind: ExplorerEntity; id: string; title: string }>()
const { t } = useI18n()
const { canShareToChat, shareToChat } = useShareToChat()
</script>
<template>
  <div class="line">
    <OrbitButton variant="soft" @click="shareExplorerLink(publicExplorerUrl(kind, id), title)"
      ><Share2 :size="16" />{{ t('explorerShared.share') }}</OrbitButton
    >
    <OrbitButton
      v-if="canShareToChat"
      variant="soft"
      @click="shareToChat({ link: chatLinks.explorer(kind, id), title })"
      ><Send :size="16" />{{ t('shareToChat.short') }}</OrbitButton
    >
  </div>
</template>
