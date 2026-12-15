<template>
  <ChainInfoSkeleton v-if="isLoading && !comment" />
  <ExplorerError v-else-if="error || !comment" :message="errorMessage" />
  <div v-else>
    <SC_ChainHead>
      <Avatar
        :src="userAvatar(comment.address, comment.userprofile?.i) ?? undefined"
        :alt="authorName"
        :fallback-text="authorName"
        :size="44"
      />
      <SC_ChainHeadText>
        <SC_ChainHeadName>
          <SC_ChainLinkBtn type="button" @click="openAccount(comment.address)">
            {{ authorName }}
          </SC_ChainLinkBtn>
          <SC_ChainBadge>{{ t('explorerShared.titleComment') }}</SC_ChainBadge>
          <SC_ChainBadge v-if="comment.deleted" class="warning">
            {{ t('chainInfo.deleted') }}
          </SC_ChainBadge>
        </SC_ChainHeadName>
        <SC_ChainHeadSub>
          <HashLink
            :hash="comment.address"
            :to="{ name: 'explorer-address', params: { address: comment.address } }"
          />
        </SC_ChainHeadSub>
      </SC_ChainHeadText>
    </SC_ChainHead>

    <SC_ChainQuote v-if="text.message">{{ text.message }}</SC_ChainQuote>

    <SC_TxMetaGrid>
      <SC_TxMetaCell>
        <SC_TxMetaLabel>{{ t('chainInfo.written') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>
          {{ formatDateTimeExact(comment.time) }}
          <SC_ChainMuted v-if="comment.block">
            · #{{ formatExplorerNumber(comment.block) }}
          </SC_ChainMuted>
        </SC_TxMetaValue>
      </SC_TxMetaCell>
      <SC_TxMetaCell>
        <SC_TxMetaLabel>{{ t('chainInfo.publicationTx') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>
          <HashLink :hash="comment.id" :to="txRoute(comment.id)" />
        </SC_TxMetaValue>
      </SC_TxMetaCell>

      <SC_TxMetaCell>
        <SC_TxMetaLabel>{{ t('chainInfo.edits') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>
          <template v-if="comment.edit && comment.timeUpd">
            {{ t('chainInfo.editedAt', { date: formatDateTimeExact(comment.timeUpd) }) }}
          </template>
          <SC_ChainMuted v-else>{{ t('chainInfo.noEdits') }}</SC_ChainMuted>
        </SC_TxMetaValue>
      </SC_TxMetaCell>
      <SC_TxMetaCell>
        <SC_TxMetaLabel>{{ t('chainInfo.toPost') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>
          <SC_ChainLinkBtn type="button" @click="openPost(comment.postid)">
            {{ shortenHash(comment.postid) }}
          </SC_ChainLinkBtn>
        </SC_TxMetaValue>
      </SC_TxMetaCell>

      <SC_TxMetaCell v-if="replyTo">
        <SC_TxMetaLabel>{{ t('chainInfo.replyTo') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>
          <SC_ChainLinkBtn type="button" @click="openComment(replyTo)">
            {{ shortenHash(replyTo) }}
          </SC_ChainLinkBtn>
        </SC_TxMetaValue>
      </SC_TxMetaCell>
      <SC_TxMetaCell>
        <SC_TxMetaLabel>{{ t('chainInfo.coins') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>
          <template v-if="coins > 0">{{ formatExplorerPkoin(coins) }} PKOIN</template>
          <SC_ChainMuted v-else-if="tx">{{ t('chainInfo.noCoins') }}</SC_ChainMuted>
          <SC_ChainMuted v-else>{{ EM_DASH }}</SC_ChainMuted>
        </SC_TxMetaValue>
      </SC_TxMetaCell>

      <SC_TxMetaCell>
        <SC_TxMetaLabel>{{ t('chainInfo.commentVotes') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>+{{ comment.scoreUp ?? 0 }} / −{{ comment.scoreDown ?? 0 }}</SC_TxMetaValue>
      </SC_TxMetaCell>
      <SC_TxMetaCell>
        <SC_TxMetaLabel>{{ t('chainInfo.replies') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>{{ formatExplorerNumber(comment.children ?? 0) }}</SC_TxMetaValue>
      </SC_TxMetaCell>

      <SC_TxMetaCell v-if="text.images.length || text.url">
        <SC_TxMetaLabel>{{ t('chainInfo.attachments') }}</SC_TxMetaLabel>
        <SC_TxMetaValue>
          <div v-if="text.images.length">
            {{ t('chainInfo.images', { n: text.images.length }) }}
          </div>
          <div v-if="text.url">{{ text.url }}</div>
        </SC_TxMetaValue>
      </SC_TxMetaCell>
    </SC_TxMetaGrid>

    <SC_TxRawToggle type="button" @click="showRaw = !showRaw">
      {{ showRaw ? t('explorerPage.rawJsonHide') : t('explorerPage.rawJsonShow') }}
    </SC_TxRawToggle>
    <SC_TxRawPre v-if="showRaw">{{ rawJson }}</SC_TxRawPre>
  </div>
</template>

<script setup lang="ts">
import { Avatar } from '@/components'
import HashLink from '@/pages/block-explorer-page/components/shared/hash-link.vue'
import ExplorerError from '@/pages/block-explorer-page/components/shared/explorer-error.vue'
import {
  formatExplorerNumber,
  formatExplorerPkoin,
  shortenHash,
} from '@/pages/block-explorer-page/components/shared/format-explorer'
import {
  SC_TxMetaGrid,
  SC_TxMetaCell,
  SC_TxMetaLabel,
  SC_TxMetaValue,
  SC_TxRawToggle,
  SC_TxRawPre,
} from '@/pages/block-explorer-page/tx-page/tx-page.styled'
import { formatDateTimeExact } from '@/helpers/common/date-formatter'
import { userAvatar } from '@/services/user-names'
import ChainInfoSkeleton from './chain-info-skeleton.vue'
import {
  SC_ChainHead,
  SC_ChainHeadText,
  SC_ChainHeadName,
  SC_ChainHeadSub,
  SC_ChainBadge,
  SC_ChainLinkBtn,
  SC_ChainMuted,
  SC_ChainQuote,
} from '../chain-info.styled'
import { useChainComment } from '@/features/explorer/cards/use-chain-comment'
defineOptions({ name: 'ChainCommentView' })

const p = defineProps<{ id: string; postId: string }>()

const {
  t,
  EM_DASH,
  isLoading,
  error,
  errorMessage,
  txRoute,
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
