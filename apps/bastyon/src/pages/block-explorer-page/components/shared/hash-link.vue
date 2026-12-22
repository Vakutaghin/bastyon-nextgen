<template>
  <SC_HashLink :title="hash">
    <RouterLink v-if="to" v-slot="{ navigate, href }" custom :to="to">
      <SC_HashLinkAnchor
        :href="href"
        @click="onClick($event, navigate)"
        @mouseenter="prefetch"
        @focus="prefetch"
      >
        {{ display }}
      </SC_HashLinkAnchor>
    </RouterLink>
    <SC_HashLinkText v-else>{{ display }}</SC_HashLinkText>

    <SC_HashLinkCopy
      v-if="copyable"
      type="button"
      :title="t('explorerShared.copy')"
      @click.stop="copy"
    >
      <CopyOutlined :style="ICON_SIZE_XS" />
    </SC_HashLinkCopy>
  </SC_HashLink>
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { CopyOutlined } from '@/components/icons'
import { appToast } from '@/services/toast/app-toast'
import { prefetchExplorerTarget } from '@/composables/use-block-explorer-queries'
import { shortenHash } from './format-explorer'
import { CHAIN_LINK_KEY, chainTargetForRoute } from '@/b-components/chain-info/chain-link'
import { ICON_SIZE_XS } from '@/styles/icon-styles'
import {
  SC_HashLink,
  SC_HashLinkAnchor,
  SC_HashLinkText,
  SC_HashLinkCopy,
} from './hash-link.styled'

const p = withDefaults(
  defineProps<{
    hash: string
    to?: RouteLocationRaw
    /** Если задано — показываем целиком, иначе укорачиваем middle-ellipsis. */
    full?: boolean
    copyable?: boolean
    head?: number
    tail?: number
  }>(),
  {
    full: false,
    copyable: true,
    head: 8,
    tail: 6,
  }
)

const { t } = useI18n()
const queryClient = useQueryClient()

const display = computed(() => (p.full ? p.hash : shortenHash(p.hash, p.head, p.tail)))

// В модалке «В блокчейне» транзакция и адрес открываются в ней же. С
// модификатором — как обычная ссылка.
const openInChainModal = inject(CHAIN_LINK_KEY, null)

function onClick(e: MouseEvent, navigate: (e?: MouseEvent) => unknown) {
  const target =
    openInChainModal && !e.metaKey && !e.ctrlKey && !e.shiftKey ? chainTargetForRoute(p.to) : null
  if (target) {
    e.preventDefault()
    openInChainModal!(target)
    return
  }
  void navigate(e)
}

// Прогреваем кэш целевой страницы при наведении/фокусе — клик откроет её мгновенно
// из кэша. prefetchQuery уважает staleTime, поэтому повторные наведения не спамят сеть.
function prefetch() {
  prefetchExplorerTarget(queryClient, p.to)
}

async function copy() {
  try {
    await window.navigator.clipboard.writeText(p.hash)
    appToast.success({ message: t('explorerShared.copied') })
  } catch {
    appToast.error({ message: t('explorerShared.copyFailed') })
  }
}
</script>
