<script setup lang="ts">
import AccountSummary from '../../controls/account-summary.vue'
import { SC_Info } from './styled'
import HashValue from '../hash-value.vue'
import ExplorerError from '../chain-error.vue'
import {
  formatExplorerNumber,
  formatExplorerPkoin,
  shortenHash,
} from '@/features/explorer/format-explorer'
import { formatDateTimeExact } from '@/helpers/common/date-formatter'
import { userAvatar } from '@/services/user-names'
import OrbitSkeleton from '../../loader/orbit-skeleton.vue'
import { useChainComment } from '@/features/explorer/cards/use-chain-comment'
defineOptions({ name: 'ChainCommentView' })

const p = defineProps<{ id: string; postId: string }>()

const {
  t,
  EM_DASH,
  isLoading,
  error,
  errorMessage,
  comment,
  tx,
  coins,
  authorName,
  text,
  replyTo,
  showRaw,
  rawJson,
  openPost,
  openComment,
  openAccount,
} = useChainComment(p)
</script>

<template>
  <OrbitSkeleton :rows="5" v-if="isLoading && !comment" />
  <ExplorerError v-else-if="error || !comment" :message="errorMessage" />
  <SC_Info v-else>
    <div class="ChainHead">
      <button class="person" type="button" @click="openAccount(comment.address)">
        <AccountSummary
          :image="userAvatar(comment.address, comment.userprofile?.i) ?? undefined"
          :title="authorName"
        />
      </button>
      <div class="ChainHeadText">
        <div class="ChainHeadName">
          <span class="ChainBadge">{{ t('explorerShared.titleComment') }}</span>
          <span class="ChainBadge" v-if="comment.deleted">
            {{ t('chainInfo.deleted') }}
          </span>
        </div>
        <div class="ChainHeadSub">
          <HashValue :value="comment.address" kind="address" />
        </div>
      </div>
    </div>

    <blockquote class="ChainQuote" v-if="text.message">{{ text.message }}</blockquote>

    <div class="TxMetaGrid">
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.written') }}</small>
        <div class="TxMetaValue">
          {{ formatDateTimeExact(comment.time) }}
          <small class="ChainMuted" v-if="comment.block">
            · #{{ formatExplorerNumber(comment.block) }}
          </small>
        </div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.publicationTx') }}</small>
        <div class="TxMetaValue">
          <HashValue :value="comment.id" kind="tx" />
        </div>
      </div>

      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.edits') }}</small>
        <div class="TxMetaValue">
          <template v-if="comment.edit && comment.timeUpd">
            {{ t('chainInfo.editedAt', { date: formatDateTimeExact(comment.timeUpd) }) }}
          </template>
          <small class="ChainMuted" v-else>{{ t('chainInfo.noEdits') }}</small>
        </div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.toPost') }}</small>
        <div class="TxMetaValue">
          <button class="ChainLinkBtn" type="button" @click="openPost(comment.postid)">
            {{ shortenHash(comment.postid) }}
          </button>
        </div>
      </div>

      <div class="TxMetaCell" v-if="replyTo">
        <small class="TxMetaLabel">{{ t('chainInfo.replyTo') }}</small>
        <div class="TxMetaValue">
          <button class="ChainLinkBtn" type="button" @click="openComment(replyTo)">
            {{ shortenHash(replyTo) }}
          </button>
        </div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.coins') }}</small>
        <div class="TxMetaValue">
          <template v-if="coins > 0">{{ formatExplorerPkoin(coins) }} PKOIN</template>
          <small class="ChainMuted" v-else-if="tx">{{ t('chainInfo.noCoins') }}</small>
          <small class="ChainMuted" v-else>{{ EM_DASH }}</small>
        </div>
      </div>

      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.commentVotes') }}</small>
        <div class="TxMetaValue">+{{ comment.scoreUp ?? 0 }} / −{{ comment.scoreDown ?? 0 }}</div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.replies') }}</small>
        <div class="TxMetaValue">{{ formatExplorerNumber(comment.children ?? 0) }}</div>
      </div>

      <div class="TxMetaCell" v-if="text.images.length || text.url">
        <small class="TxMetaLabel">{{ t('chainInfo.attachments') }}</small>
        <div class="TxMetaValue">
          <div v-if="text.images.length">
            {{ t('chainInfo.images', { n: text.images.length }) }}
          </div>
          <div v-if="text.url">{{ text.url }}</div>
        </div>
      </div>
    </div>

    <button class="TxRawToggle" type="button" @click="showRaw = !showRaw">
      {{ showRaw ? t('explorerPage.rawJsonHide') : t('explorerPage.rawJsonShow') }}
    </button>
    <pre class="TxRawPre" v-if="showRaw">{{ rawJson }}</pre>
  </SC_Info>
</template>
