<script setup lang="ts">
import { computed, provide, watch, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, ArrowUpRight } from '@lucide/vue'
import { useChainInfoStore } from '@/stores/chain-info-store'
import { CHAIN_LINK_KEY, explorerRouteFor } from '@/features/explorer/cards/chain-link'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import ChainPost from './cards/chain-post-view.vue'
import ChainComment from './cards/chain-comment-view.vue'
import ChainAccount from './cards/chain-account-view.vue'
import ChainTx from './cards/chain-tx-view.vue'
const { t } = useI18n()
const store = useChainInfoStore()
provide(CHAIN_LINK_KEY, (target) => store.push(target))
function openPage(event: MouseEvent, navigate: (event: MouseEvent) => unknown) {
  navigate(event)
  // RouterLink пропускает открытие в новой вкладке. При переходе на текущий URL
  // маршрут не изменится, но окно с карточкой все равно нужно закрыть.
  if (event.defaultPrevented) store.leave()
}
const current = computed(() => store.current)
const step = computed(() => JSON.stringify(store.stack))
const body = useTemplateRef<HTMLElement>('body')
watch(
  step,
  () => {
    if (!body.value) return
    body.value.parentElement?.scrollTo(0, 0)
    body.value.focus({ preventScroll: true })
  },
  { flush: 'post' }
)
</script>
<template>
  <OrbitDialog
    :open="store.isOpen"
    placement="editor"
    :title="t('chainInfo.title')"
    @update:open="store.close()"
  >
    <div v-if="current" :key="step" ref="body" tabindex="-1" :data-card="current.kind">
      <OrbitButton v-if="store.canGoBack" variant="ghost" @click="store.back()"
        ><ArrowLeft :size="16" />{{ t('chainInfo.back') }}</OrbitButton
      >
      <ChainPost v-if="current.kind === 'post'" :txid="current.txid" />
      <ChainAccount v-else-if="current.kind === 'account'" :address="current.address" />
      <ChainComment
        v-else-if="current.kind === 'comment'"
        :id="current.id"
        :post-id="current.postId"
      />
      <ChainTx v-else :txid="current.txid" />
    </div>
    <template #actions>
      <RouterLink v-if="current" :to="explorerRouteFor(current)" custom v-slot="{ href, navigate }">
        <a :href="href" @click="openPage($event, navigate)"
          >{{ t('chainInfo.openInExplorer') }} <ArrowUpRight :size="16"
        /></a>
      </RouterLink>
    </template>
  </OrbitDialog>
</template>
