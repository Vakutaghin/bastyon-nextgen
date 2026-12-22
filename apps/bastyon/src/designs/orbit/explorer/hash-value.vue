<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Copy, Check, CircleAlert } from '@lucide/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { prefetchExplorerTarget } from '@/composables/use-block-explorer-queries'
import { shortenHash } from '@/features/explorer/format-explorer'
import { copyText } from '@/helpers/common/clipboard'
import { SC_Hash } from './styled'
const props = defineProps<{ value: string; kind?: 'block' | 'tx' | 'address'; full?: boolean }>()
import { usePreviewLink } from './use-tx-preview'
const { nested } = usePreviewLink()
const client = useQueryClient()
const { t } = useI18n()
const target = computed(() =>
  props.kind === 'block'
    ? { name: 'explorer-block', params: { hashOrHeight: props.value } }
    : props.kind === 'tx'
      ? { name: 'explorer-tx', params: { txid: props.value } }
      : props.kind === 'address'
        ? { name: 'explorer-address', params: { address: props.value } }
        : null
)
const label = computed(() => (props.full ? props.value : shortenHash(props.value)))
function warm() {
  if (target.value) prefetchExplorerTarget(client, target.value)
}
const copied = ref<boolean>()
watch(
  () => props.value,
  () => {
    copied.value = undefined
  }
)
async function copy() {
  const value = props.value
  const ok = await copyText(value)
  if (value === props.value) copied.value = ok
}
</script>
<template>
  <SC_Hash v-if="value" :title="value">
    <RouterLink v-if="target" custom v-slot="{ href, navigate }" :to="target"
      ><a :href="href" @click="nested($event, target, navigate)" @focus="warm" @mouseenter="warm">{{
        label
      }}</a></RouterLink
    >
    <code v-else>{{ label }}</code>
    <button
      type="button"
      :aria-label="t('explorerShared.copy') + ' ' + value"
      :title="t('explorerShared.copy')"
      @click="copy"
    >
      <component :is="copied === undefined ? Copy : copied ? Check : CircleAlert" :size="15" />
    </button>
    <small role="status" v-if="copied !== undefined">{{
      t(copied ? 'explorerShared.copied' : 'explorerShared.copyFailed')
    }}</small>
  </SC_Hash>
</template>
