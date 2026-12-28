<script setup lang="ts">
import { ref, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { LockKeyhole, File, ChevronDown, ChevronUp } from '@lucide/vue'
import { useMessengerStore } from '@/features/messenger/store'
import type { useMessageContent } from '@/features/messenger/room/use-message-content'
import { messageLinkPreview } from '@/features/messenger/room/message-links'
import { loadCollectionCard } from '@/features/messenger/room/load-collection'
import { parseIpfsInput } from '@/helpers/ipfs/ipfs-link'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { useOpenIpfs } from '../media/use-open-ipfs'
import OrbitButton from '../controls/orbit-button.vue'
import LinkCard from '../media/link-card.vue'
import TransactionPreview from './transaction-preview.vue'
import LinkedPost from './linked-post.vue'
const props = defineProps<{
  content: ReturnType<typeof useMessageContent>
  privateMessage: boolean
}>()
const { messageSegments, previewItems } = props.content
const store = useMessengerStore()
const router = useRouter()
const open = useOpenIpfs()
const { t } = useI18n()
const expanded = ref(false)
const cards = computed(() =>
  previewItems.value.filter(
    ({ preview }) => preview && (!props.privateMessage || preview.kind !== 'external')
  )
)
const items = computed(() => (expanded.value ? cards.value : cards.value.slice(0, 1)))
const collections = ref<Record<string, string>>({})
watch(messageSegments, () => (expanded.value = false))
watch(
  items,
  async (list) => {
    if (props.privateMessage) return
    for (const { preview } of list) {
      if (preview?.kind !== 'entity') continue
      const entity = preview.target
      if (entity.kind === 'profile') {
        if (!store.userProfiles[entity.address]) void store.fetchProfiles([entity.address])
      } else {
        const c = await loadCollectionCard(entity.txid)
        if (c?.caption) collections.value[entity.txid] = c.caption
      }
    }
  },
  { immediate: true }
)
function profile(address: string) {
  store.closeFullScreen()
  void router.push({ name: 'profile', params: { userName: address } })
}
function visit(url: string, e?: MouseEvent) {
  const file = parseIpfsInput(url)
  if (file) {
    e?.preventDefault()
    open(file)
    return
  }
  const card = messageLinkPreview(url, false)
  if (card?.kind !== 'post' && card?.kind !== 'entity') return
  e?.preventDefault()
  if ('address' in card.target) return profile(card.target.address)
  store.closeFullScreen()
  void router.push({
    name: card.kind === 'post' ? 'post' : 'collection',
    params: { txid: card.target.txid },
  })
}
</script>
<template>
  <span v-if="messageSegments.length" class="copy message-text message-inline" dir="auto"
    ><template v-for="(seg, i) in messageSegments" :key="i"
      ><span v-if="seg.kind === 'text'">{{ seg.text }}</span
      ><a
        v-else-if="seg.kind === 'link'"
        :href="seg.url"
        rel="noopener noreferrer ugc"
        target="_blank"
        draggable="false"
        @click="visit(seg.url, $event)"
        >{{ seg.label }}</a
      ><button type="button" v-else @click="profile(seg.address)">
        @{{ store.userProfiles[seg.address]?.name || seg.name }}
      </button></template
    ></span
  >
  <div v-if="items.length" class="previews">
    <template v-for="({ url, preview }, i) in items" :key="url">
      <TransactionPreview
        v-if="preview?.kind === 'transaction'"
        :txid="preview.txid"
        :automatic="preview.automatic"
        :url="url"
      />
      <LinkCard
        v-else-if="preview?.kind === 'external' && !privateMessage"
        :url="url"
        :first="i === 0"
        fallback
      />
      <button v-else-if="preview" type="button" class="embed" @click="visit(url)">
        <template v-if="preview.kind === 'post'">
          <span v-if="privateMessage">{{ t('chat.postInBastyon') }}</span>
          <LinkedPost v-else :target="preview.target" />
        </template>
        <template v-else-if="preview.kind === 'entity'">
          <span v-if="preview.target.kind === 'profile'"
            >{{ t('chat.profileCard') }} -
            {{ store.userProfiles[preview.target.address]?.name || preview.target.address }}</span
          >
          <span v-else>{{ collections[preview.target.txid] || t('chat.collectionCard') }}</span>
        </template>
        <template v-else-if="preview.kind === 'ipfs'">
          <LockKeyhole v-if="preview.file.secret" :size="18" /><File v-else :size="18" />
          <strong>{{ preview.file.name || t('messenger.ipfsCardNoName') }}</strong>
          <small
            >{{ t(preview.file.secret ? 'messenger.ipfsCardPrivate' : 'messenger.ipfsCardPublic') }}
            {{ preview.file.size ? formatFileSize(preview.file.size) : '' }}</small
          >
        </template>
        <span v-else>IPNS</span>
      </button>
      <OrbitButton
        v-if="i === 0 && cards.length > 1"
        variant="soft"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        <ChevronUp v-if="expanded" :size="16" /><ChevronDown v-else :size="16" />
        {{
          expanded ? t('common.collapseLinks') : t('common.moreLinks', { count: cards.length - 1 })
        }}
      </OrbitButton>
    </template>
  </div>
</template>
