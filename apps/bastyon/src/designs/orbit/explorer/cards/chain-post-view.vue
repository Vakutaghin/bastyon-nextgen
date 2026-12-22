<script setup lang="ts">
import AccountSummary from '../../controls/account-summary.vue'
import { SC_Info } from './styled'
import HashValue from '../hash-value.vue'
import ExplorerError from '../chain-error.vue'
import { formatExplorerNumber, shortenHash } from '@/features/explorer/format-explorer'
import { formatDateTimeExact } from '@/helpers/common/date-formatter'
import { userAvatar } from '@/services/user-names'
import { averageScore } from '@/features/explorer/cards/chain-info-data'
import OrbitSkeleton from '../../loader/orbit-skeleton.vue'
import ChainPeople from './chain-people.vue'
import { useChainPost } from '@/features/explorer/cards/use-chain-post'
defineOptions({ name: 'ChainPostView' })

const p = defineProps<{ txid: string }>()

const {
  t,
  EM_DASH,
  isLoading,
  error,
  errorMessage,
  content,
  actions,
  versions,
  editCount,
  txById,
  publication,
  lastEdit,
  heightOf,
  authorName,
  typeLabel,
  isDeleted,
  textChars,
  showRaw,
  rawJson,
  openTx,
  openPost,
  openAccount,
} = useChainPost(p)
</script>

<template>
  <OrbitSkeleton :rows="5" v-if="isLoading && !content" />
  <ExplorerError v-else-if="error || !content" :message="errorMessage" />
  <SC_Info v-else>
    <div class="ChainHead">
      <button class="person" type="button" @click="openAccount(content.address)">
        <AccountSummary
          :image="userAvatar(content.address, content.userprofile?.i) ?? undefined"
          :title="authorName"
        />
      </button>
      <div class="ChainHeadText">
        <div class="ChainHeadName">
          <span class="ChainBadge">{{ typeLabel }}</span>
          <span class="ChainBadge" v-if="isDeleted">{{ t('chainInfo.deleted') }}</span>
        </div>
        <div class="ChainHeadSub">
          <HashValue :value="content.address" kind="address" />
        </div>
      </div>
    </div>

    <div class="TxMetaGrid">
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.published') }}</small>
        <div class="TxMetaValue">
          <template v-if="publication">
            {{ formatDateTimeExact(publication.nTime) }}
            <small class="ChainMuted"> · #{{ formatExplorerNumber(publication.height) }}</small>
          </template>
          <template v-else>{{ formatDateTimeExact(content.time) }}</template>
        </div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.publicationTx') }}</small>
        <div class="TxMetaValue">
          <HashValue :value="content.txid" kind="tx" />
        </div>
      </div>

      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.edits') }}</small>
        <div class="TxMetaValue">
          <template v-if="editCount">
            {{ t('chainInfo.editsCount', { n: editCount }) }}
            <small class="ChainMuted" v-if="lastEdit">
              · {{ formatDateTimeExact(lastEdit.nTime) }}
            </small>
          </template>
          <small class="ChainMuted" v-else>{{ t('chainInfo.noEdits') }}</small>
        </div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.language') }}</small>
        <div class="TxMetaValue">{{ content.l ? content.l.toUpperCase() : EM_DASH }}</div>
      </div>

      <div class="TxMetaCell" v-if="content.c">
        <small class="TxMetaLabel">{{ t('chainInfo.caption') }}</small>
        <div class="TxMetaValue">{{ content.c }}</div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.text') }}</small>
        <div class="TxMetaValue">
          <template v-if="textChars">{{ t('chainInfo.textChars', { n: textChars }) }}</template>
          <small class="ChainMuted" v-else>{{ EM_DASH }}</small>
        </div>
      </div>

      <div class="TxMetaCell" v-if="content.t?.length">
        <small class="TxMetaLabel">{{ t('chainInfo.tags') }}</small>
        <div class="TxMetaValue">
          <div class="ChainTags">
            <span v-for="tag in content.t" :key="tag">#{{ tag }}</span>
          </div>
        </div>
      </div>
      <div class="TxMetaCell" v-if="content.i?.length || content.u">
        <small class="TxMetaLabel">{{ t('chainInfo.attachments') }}</small>
        <div class="TxMetaValue">
          <div v-if="content.i?.length">{{ t('chainInfo.images', { n: content.i.length }) }}</div>
          <div v-if="content.u">{{ content.u }}</div>
        </div>
      </div>
      <div class="TxMetaCell" v-if="content.r">
        <small class="TxMetaLabel">{{ t('chainInfo.repostOf') }}</small>
        <div class="TxMetaValue">
          <button class="ChainLinkBtn" type="button" @click="openPost(content.r)">
            {{ shortenHash(content.r) }}
          </button>
        </div>
      </div>

      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.ratings') }}</small>
        <div class="TxMetaValue">
          <template v-if="content.scoreCnt">
            ★ {{ averageScore(content) }}
            <small class="ChainMuted"
              >· {{ t('chainInfo.ratingsCount', { n: content.scoreCnt }) }}</small
            >
          </template>
          <small class="ChainMuted" v-else>{{ t('chainInfo.noRatings') }}</small>
        </div>
      </div>
      <div class="TxMetaCell">
        <small class="TxMetaLabel">{{ t('chainInfo.commentsReposts') }}</small>
        <div class="TxMetaValue">
          {{ formatExplorerNumber(content.comments ?? 0) }} /
          {{ formatExplorerNumber(content.reposted ?? 0) }}
        </div>
      </div>
    </div>

    <section class="ChainSection" v-if="editCount">
      <h3 class="ChainSectionTitle">{{ t('chainInfo.versions') }}</h3>
      <div class="ChainList">
        <button
          class="ChainRow"
          v-for="v in versions"
          :key="v.txid"
          type="button"
          @click="openTx(v.txid)"
        >
          <b class="ChainRowLabel">
            {{
              v.index === 0
                ? t('chainInfo.versionOriginal')
                : t('chainInfo.versionEdit', { n: v.index })
            }}
            <small class="ChainMuted" v-if="v.current">
              · {{ t('chainInfo.versionCurrent') }}</small
            >
          </b>
          <code class="ChainRowHash">{{ v.txid }}</code>
          <small class="ChainRowMeta">
            <template v-if="heightOf(v)">#{{ formatExplorerNumber(heightOf(v)) }}</template>
          </small>
          <small class="ChainRowMeta">
            <template v-if="txById[v.txid]">{{
              formatDateTimeExact(txById[v.txid]!.nTime)
            }}</template>
          </small>
        </button>
      </div>
    </section>

    <section class="ChainSection" v-if="actions?.scores.length">
      <h3 class="ChainSectionTitle">{{ t('chainInfo.ratedBy') }}</h3>
      <ChainPeople :people="actions.scores" />
    </section>
    <section class="ChainSection" v-if="actions?.boosters.length">
      <h3 class="ChainSectionTitle">{{ t('chainInfo.boostedBy') }}</h3>
      <ChainPeople :people="actions.boosters" />
    </section>
    <section class="ChainSection" v-if="actions?.donors.length">
      <h3 class="ChainSectionTitle">{{ t('chainInfo.donatedBy') }}</h3>
      <ChainPeople :people="actions.donors" />
    </section>

    <button class="TxRawToggle" type="button" @click="showRaw = !showRaw">
      {{ showRaw ? t('explorerPage.rawJsonHide') : t('explorerPage.rawJsonShow') }}
    </button>
    <pre class="TxRawPre" v-if="showRaw">{{ rawJson }}</pre>
  </SC_Info>
</template>
