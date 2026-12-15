<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useShareToChat } from '@/composables/use-share-to-chat'
import { Send, CodeXml, Link2, Share2, Blocks, ArrowUpRight } from '@lucide/vue'
import { chatLinks, publicPostUrl, publicEmbedCode } from '@/helpers/common/share-origin'
import { SHARE_TARGETS } from '@/helpers/common/share-targets'
import { copyText } from '@/helpers/common/clipboard'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Share } from './styled'
import { usePreviewLink } from '../explorer/use-tx-preview'

const { open } = usePreviewLink()
function preview(event: MouseEvent) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  emit('close')
  open(event, { kind: 'post', txid: props.id })
}
const props = defineProps<{ id: string; label: string; chat: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { canShareToChat, shareToChat } = useShareToChat()
function sendToChat() {
  if (!props.chat || !canShareToChat.value) return
  emit('close')
  shareToChat({ link: chatLinks.post(props.id), title: props.label })
}
const { t } = useI18n()
const url = computed(() => publicPostUrl(props.id))
const message = ref('')
const native = typeof navigator.share === 'function'
async function copy(embed = false) {
  const ok = await copyText(embed ? publicEmbedCode(props.id) : url.value)
  message.value = ok
    ? embed
      ? 'postCard.embedCopied'
      : 'postCard.linkCopied'
    : 'explorerShared.copyFailed'
}
async function share() {
  message.value = ''
  try {
    await navigator.share({ url: url.value, text: props.label })
  } catch (error) {
    if ((error as Error)?.name !== 'AbortError') message.value = 'postCard.shareFailed'
  }
}
</script>
<template>
  <OrbitDialog :open="true" :title="t('postCard.shareAction')" @update:open="$emit('close')">
    <SC_Share>
      <OrbitButton v-if="props.chat && canShareToChat" @click="sendToChat"
        ><Send :size="18" />{{ t('shareToChat.action') }}</OrbitButton
      >
      <OrbitButton variant="soft" @click="copy()"
        ><Link2 :size="18" />{{ t('postCard.copyLink') }}</OrbitButton
      >
      <OrbitButton variant="ghost" @click="copy(true)"
        ><CodeXml :size="18" />{{ t('postCard.copyEmbed') }}</OrbitButton
      >
      <OrbitButton v-if="native" variant="ghost" @click="share"
        ><Share2 :size="18" />{{ t('postCard.shareVia') }}</OrbitButton
      >
      <span role="status" v-if="message">{{ t(message) }}</span>
      <a
        v-for="item in SHARE_TARGETS"
        :key="item.key"
        :href="item.buildUrl(url, label)"
        target="_blank"
        rel="noopener noreferrer"
        >{{ item.label }}<ArrowUpRight :size="16"
      /></a>
      <RouterLink custom v-slot="{ href }" :to="{ name: 'explorer-tx', params: { txid: id } }">
        <a :href="href" @click="preview"
          ><Blocks :size="18" />{{ t('chainInfo.action') }}</a
        ></RouterLink
      >
    </SC_Share>
  </OrbitDialog>
</template>
