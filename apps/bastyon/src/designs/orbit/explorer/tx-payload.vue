<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePayloadLinks } from '@/features/explorer/use-payload-links'
import type { PocketPayload } from '@/features/explorer/parse-pocketnet-payload'
import { formatExplorerPkoin } from '@/features/explorer/format-explorer'
import HashValue from './hash-value.vue'
import ChainField from './chain-field.vue'
const props = defineProps<{ payload: PocketPayload; detailed?: boolean }>()
const { t } = useI18n()
const { title, actions } = usePayloadLinks(props)
const post = computed(() =>
  'postId' in props.payload
    ? props.payload.postId
    : props.payload.kind === 'comment'
      ? props.payload.parentPostId
      : ''
)
const fields = computed(() => {
  const p = props.payload
  const rows: { label: string; kind: 'tx' | 'address'; value: string }[] = []
  function address(label: string, value: string) {
    rows.push({ label, kind: 'address', value })
  }
  function tx(label: string, value: string) {
    rows.push({ label, kind: 'tx', value })
  }
  if ('author' in p) address('author', p.author)
  if ('voter' in p) address('votes', p.voter)
  if ('commentId' in p) tx('commentId', p.commentId)
  if (p.kind === 'comment-edit') {
    tx('edit', p.editTxId)
    tx('original', p.originalCommentId)
  }
  if (p.kind === 'subscribe') {
    address(p.isUnsubscribe ? 'unsubscribed' : 'subscribed', p.from)
    address(p.isUnsubscribe ? 'fromWhom' : 'toWhom', p.to)
  }
  if (p.kind === 'block-user') {
    address(p.isUnblock ? 'unblocked' : 'blocked', p.actor)
    address('whom', p.target)
  }
  if (p.kind === 'account') address('account', p.account)
  if (p.kind === 'boost') address('boosts', p.booster)
  if (post.value) tx('post', post.value)
  return rows
})
</script>
<template>
  <div class="record">
    <ChainField :label="t('explorerPage.txMetaPocketnet')" term="pocketPayload"
      ><strong>{{ title }}</strong></ChainField
    >
    <b v-if="'value' in payload"
      >{{ t('explorerShared.vote') }} {{ payload.value
      }}{{ payload.kind === 'upvote-share' ? '/5' : '' }}</b
    >
    <b v-if="payload.kind === 'boost'"
      >{{ t('explorerShared.amount') }} {{ formatExplorerPkoin(payload.amount) }} PKOIN</b
    >
    <div v-for="item in fields" :key="item.label" class="row">
      <small>{{ t('explorerShared.' + item.label) }}</small>
      <HashValue :value="item.value" :kind="item.kind" :full="detailed" />
    </div>
    <div class="line">
      <RouterLink v-for="a in actions" :key="a.label" :to="a.to">{{ a.label }}</RouterLink>
      <RouterLink
        v-if="post"
        :to="{
          name: 'post',
          params: { txid: post },
          query: payload.kind === 'comment' ? { commentid: payload.commentId } : {},
        }"
        >{{ t('explorerShared.toPost') }}</RouterLink
      >
    </div>
  </div>
</template>
