<template>
  <SC_PayloadCard v-if="payload">
    <SC_PayloadHeader>
      <SC_PayloadIcon>{{ icon }}</SC_PayloadIcon>
      <SC_PayloadTitle>{{ title }}</SC_PayloadTitle>
    </SC_PayloadHeader>

    <SC_PayloadFields>
      <!-- POST / VIDEO / ARTICLE / STREAM -->
      <template v-if="payload.kind === 'post'">
        <SC_PayloadFieldLabel>{{ t('explorerShared.author') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.author" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.contentId') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.postId" :to="txRoute(payload.postId)"
        /></SC_PayloadFieldValue>
      </template>

      <!-- COMMENT -->
      <template v-else-if="payload.kind === 'comment'">
        <SC_PayloadFieldLabel>{{ t('explorerShared.author') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.author" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.commentId') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.commentId" :to="txRoute(payload.commentId)"
        /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.toPost') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.parentPostId" :to="txRoute(payload.parentPostId)"
        /></SC_PayloadFieldValue>
      </template>

      <!-- COMMENT EDIT -->
      <template v-else-if="payload.kind === 'comment-edit'">
        <SC_PayloadFieldLabel>{{ t('explorerShared.author') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.author" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.edit') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.editTxId" :to="txRoute(payload.editTxId)"
        /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.original') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.originalCommentId" :to="txRoute(payload.originalCommentId)"
        /></SC_PayloadFieldValue>
      </template>

      <!-- UPVOTE SHARE -->
      <template v-else-if="payload.kind === 'upvote-share'">
        <SC_PayloadFieldLabel>{{ t('explorerShared.vote') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue>
          <SC_PayloadScore>{{ payload.value }}/5</SC_PayloadScore>
          <SC_PayloadMuted>{{ t('explorerShared.stars') }}</SC_PayloadMuted>
        </SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.votes') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.voter" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.forPost') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.postId" :to="txRoute(payload.postId)"
        /></SC_PayloadFieldValue>
      </template>

      <!-- C-SCORE -->
      <template v-else-if="payload.kind === 'c-score'">
        <SC_PayloadFieldLabel>{{ t('explorerShared.vote') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue>
          <component :is="payload.value >= 0 ? SC_PayloadScore : SC_PayloadScoreNeg">
            {{ payload.value > 0 ? '+1' : payload.value }}
          </component>
        </SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.votes') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.voter" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.forComment') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.commentId" :to="txRoute(payload.commentId)"
        /></SC_PayloadFieldValue>
      </template>

      <!-- SUBSCRIBE / UNSUBSCRIBE -->
      <template v-else-if="payload.kind === 'subscribe'">
        <SC_PayloadFieldLabel>{{
          payload.isUnsubscribe ? t('explorerShared.unsubscribed') : t('explorerShared.subscribed')
        }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.from" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{
          payload.isUnsubscribe ? t('explorerShared.fromWhom') : t('explorerShared.toWhom')
        }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.to" /></SC_PayloadFieldValue>
      </template>

      <!-- BLOCK / UNBLOCK -->
      <template v-else-if="payload.kind === 'block-user'">
        <SC_PayloadFieldLabel>{{
          payload.isUnblock ? t('explorerShared.unblocked') : t('explorerShared.blocked')
        }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.actor" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.whom') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.target" /></SC_PayloadFieldValue>
      </template>

      <!-- BOOST -->
      <template v-else-if="payload.kind === 'boost'">
        <SC_PayloadFieldLabel>{{ t('explorerShared.amount') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue>
          <SC_PayloadScore>{{ formatExplorerPkoin(payload.amount) }} PKOIN</SC_PayloadScore>
        </SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.boosts') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.booster" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.post') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue
          ><HashLink :hash="payload.postId" :to="txRoute(payload.postId)"
        /></SC_PayloadFieldValue>
      </template>

      <!-- ACCOUNT (setting / set) -->
      <template v-else-if="payload.kind === 'account'">
        <SC_PayloadFieldLabel>{{ t('explorerShared.account') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue><AddressLink :address="payload.account" /></SC_PayloadFieldValue>

        <SC_PayloadFieldLabel>{{ t('explorerShared.type') }}</SC_PayloadFieldLabel>
        <SC_PayloadFieldValue>
          <SC_PayloadMuted>
            {{
              payload.isSetting
                ? t('explorerShared.profileSettingsChange')
                : t('explorerShared.accountCreateUpdate')
            }}
          </SC_PayloadMuted>
        </SC_PayloadFieldValue>
      </template>
    </SC_PayloadFields>

    <SC_PayloadActions v-if="actions.length > 0">
      <RouterLink
        v-for="action in actions"
        :key="action.label"
        v-slot="{ navigate, href }"
        custom
        :to="action.to"
      >
        <SC_PayloadBtn :href="href" @click="navigate"> {{ action.label }} → </SC_PayloadBtn>
      </RouterLink>
    </SC_PayloadActions>
  </SC_PayloadCard>
</template>

<script setup lang="ts">
import { usePayloadLinks } from '@/features/explorer/use-payload-links'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import HashLink from './hash-link.vue'
import AddressLink from './address-link.vue'
import { formatExplorerPkoin } from './format-explorer'
import type { PocketPayload } from './parse-pocketnet-payload'
import {
  SC_PayloadCard,
  SC_PayloadHeader,
  SC_PayloadIcon,
  SC_PayloadTitle,
  SC_PayloadFields,
  SC_PayloadFieldLabel,
  SC_PayloadFieldValue,
  SC_PayloadActions,
  SC_PayloadBtn,
  SC_PayloadScore,
  SC_PayloadScoreNeg,
  SC_PayloadMuted,
} from './tx-payload-card.styled'

const { t } = useI18n()

const p = defineProps<{
  payload: PocketPayload | null
}>()

/** Пост и комментарий — тоже транзакции: id ведёт к транзакции первой версии. */
function txRoute(txid: string): RouteLocationRaw {
  return { name: 'explorer-tx', params: { txid } }
}

const icon = computed(() => {
  const k = p.payload?.kind
  switch (k) {
    case 'post':
      return '📝'
    case 'comment':
      return '💬'
    case 'comment-edit':
      return '✏️'
    case 'upvote-share':
      return '⭐'
    case 'c-score':
      return '👍'
    case 'subscribe':
      return p.payload?.kind === 'subscribe' && p.payload.isUnsubscribe ? '➖' : '➕'
    case 'block-user':
      return p.payload?.kind === 'block-user' && p.payload.isUnblock ? '🔓' : '🚫'
    case 'boost':
      return '🚀'
    case 'account':
      return '👤'
    default:
      return '◆'
  }
})

const { title, actions } = usePayloadLinks(p)
</script>
