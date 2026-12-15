<script setup lang="ts">
import TopicLink from '../help/topic-link.vue'
import { useI18n } from 'vue-i18n'
import { Clock3, ExternalLink } from '@lucide/vue'
import { formatPaymentAmount } from '@/helpers/common/pkoin-formatter'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useCenter } from './use-center'
import { SC_Events } from './styled'

const { t } = useI18n()
const { visible, pendingItems, kindLabel, cleanText, openPreview, go } = useCenter().pending
</script>
<template>
  <OrbitDialog v-model:open="visible" :title="t('header.pendingTitle')" placement="reader">
    <p v-if="!pendingItems.length" role="status">{{ t('header.noActiveEvents') }}</p>
    <SC_Events v-else>
      <li v-for="item in pendingItems" :key="item.key">
        <div class="line">
          <strong>{{ kindLabel(item) }}</strong
          ><small><Clock3 :size="15" />{{ t('header.awaitingConfirmation') }}</small>
        </div>
        <template v-if="item.kind === 'tx'">
          <div v-if="item.title">{{ item.title }}</div>
          <b v-if="item.amount">{{ formatPaymentAmount(item.amount) }} PKOIN</b>
          <div class="row">
            <OrbitButton
              v-if="item.postId && item.txKind !== 'postDelete'"
              variant="soft"
              @click="go('/post/' + item.postId)"
              >{{ t('header.goToPost') }}</OrbitButton
            >
            <OrbitButton v-else-if="item.address" variant="soft" @click="go('/' + item.address)">{{
              t('header.openProfile')
            }}</OrbitButton>
            <RouterLink :to="{ name: 'explorer-tx', params: { txid: item.txid } }"
              >{{ t('header.openTx') }}<ExternalLink :size="15"
            /></RouterLink>
          </div>
        </template>
        <template v-else-if="item.kind === 'post'">
          <b v-if="item.title">{{ item.title }}</b>
          <span class="snippet">{{ cleanText(item.message) }}</span>
          <div>
            <OrbitButton variant="soft" @click="openPreview(item.id)">{{
              t('header.goToPost')
            }}</OrbitButton>
          </div>
        </template>
        <template v-else>
          <span>{{ item.postTitle || t('header.untitled') }}</span>
          <b v-if="item.kind === 'rating'">{{ item.ratingValue }} / 5</b>
          <span v-else class="snippet">{{ cleanText(item.message) }}</span>
          <div>
            <OrbitButton
              variant="soft"
              @click="go('/post/' + (item.kind === 'rating' ? item.shareId : item.postId))"
              >{{ t('header.goToPost') }}</OrbitButton
            >
          </div>
        </template>
      </li>
    </SC_Events>
    <template #actions
      ><TopicLink topic="transactions">{{ t('sidebarData.tabs.help') }}</TopicLink></template
    >
  </OrbitDialog>
</template>
