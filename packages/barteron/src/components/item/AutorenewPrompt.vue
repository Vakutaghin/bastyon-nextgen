<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { useMarketI18n as useI18n } from '../../i18n'
import { useCategories, useOffersByAddress } from '../../api/queries'
import { useCardContext } from '../offer/card-context'
import { offerCardData } from '../offer/card-data'
import OfferPhoto from '../offer/OfferPhoto.vue'
import { formatDate } from '../../lib/format'
import { offerLifecycle, toOfferPayload, withPublication, type Offer } from '../../models/offer'
import { useAutorenewStore } from '../../stores/autorenew'
import { useSessionStore } from '../../stores/session'
import { useTxStore } from '../../stores/tx'
import { txErrorKey, txErrorText } from '../../lib/tx-errors'
import { dismiss, showToast, updateToast } from '../../ui/toast'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'

/**
 * On entry: my offers whose year is running out (or has run out) with
 * «Автопродление» on — one confirmation renews them all, one transaction per
 * offer, each with its own network status (PLAN.md, stage 4).
 */
const { t, locale } = useI18n()
const session = useSessionStore()
const tx = useTxStore()
const autorenew = useAutorenewStore()
const categories = useCategories()
const ctx = useCardContext()
const mine = useOffersByAddress(() => session.address)

const open = ref(false)
/** Who was asked in this visit: another account is asked about its own offers. */
const shownFor = ref<string | null>(null)
/** Not those already on their way, and only leaves: the old app refused to renew into a parent category. */
const due = computed(() => {
  const tree = categories.tree.value
  const seen = new Set<string>()
  return autorenew
    .due(mine.data.value ?? [])
    .filter((o) => {
      if (!o.hash || seen.has(o.hash) || o.address !== session.address) return false
      seen.add(o.hash)
      return true
    })
    .filter((o) => !tx.latestFor(o.hash, ['offer', 'offerRemove']))
    .filter((o) => !tree || (o.tag !== null && tree.isLeaf(o.tag)))
})

watch(
  () => [due.value.length, categories.tree.value, session.address] as const,
  ([n, tree, address]) => {
    // Nothing (left) to renew for whoever is signed in now: no dialog.
    if (!n) open.value = false
    else if (tree && address && shownFor.value !== address) {
      shownFor.value = address
      open.value = true
    }
  },
  { immediate: true }
)

function when(o: Offer) {
  return offerLifecycle(o) === 'expired'
    ? t('item.autorenew.expired', { date: formatDate(o.till, locale.value) })
    : t('item.autorenew.till', { date: formatDate(o.till, locale.value) })
}

let generation = 0
let progress: number | undefined
function cancelBatch() {
  generation++
  if (progress !== undefined) dismiss(progress)
  progress = undefined
}
watch(() => session.address, cancelBatch, { flush: 'sync' })
onBeforeUnmount(cancelBatch)

async function renewAll() {
  if (!open.value || !session.address) return
  const batch = ++generation
  const offers = [...due.value]
  const tree = categories.tree.value
  // Persist the user's choice before a pending transaction can hide the dialog.
  autorenew.snooze()
  open.value = false
  let sent = 0
  let uncertain = false
  let failed = 0
  let reason = ''
  const skipped: string[] = []
  const total = offers.length
  const progressText = (n: number) => t('item.autorenew.progress', { n, total })
  progress = showToast(progressText(0), { kind: 'progress' })
  for (const [index, o] of offers.entries()) {
    if (batch !== generation) return
    updateToast(progress, progressText(index + 1))
    // A manual edit or removal can start while the previous offer is being sent.
    if (tx.latestFor(o.hash, ['offer', 'offerRemove'])) continue
    let payload
    try {
      payload = toOfferPayload(
        withPublication(o, 'published'),
        tree ? { isLeafCategory: (id) => tree.isLeaf(id) } : {}
      )
    } catch {
      skipped.push('«' + o.caption + '»')
      continue
    }
    const result = await tx.send('offer', payload)
    if (batch !== generation) return
    if (result.status === 'failed') {
      failed++
      reason = txErrorText(result.error, t)
      // A batch-wide limit will reject every following transaction as well.
      const code = txErrorKey(result.error)
      if (
        code &&
        [
          'tooMany',
          'limit',
          'rateLimit',
          'noCoins',
          'coinsWait',
          'signIn',
          'permission',
          'banned',
          'cancelled',
          'noHost',
          'journal',
          'registering',
        ].includes(code)
      ) {
        failed += total - index - 1
        break
      }
    } else if (result.uncertain) uncertain = true
    else sent++
  }
  dismiss(progress)
  progress = undefined
  if (uncertain) showToast(t('txError.checking'), { kind: 'info' })
  if (sent) showToast(t('item.autorenew.sent', { n: sent }, sent), { kind: 'info' })
  const errors: string[] = []
  if (skipped.length) {
    const names =
      skipped.slice(0, 3).join(', ') + (skipped.length > 3 ? ' +' + (skipped.length - 3) : '')
    errors.push(t('item.autorenew.skipped', { names }, skipped.length))
  }
  if (failed) errors.push(t('item.autorenew.failed', { n: failed, reason }))
  if (errors.length) showToast(errors.join(' '), { kind: 'error' })
}

function later() {
  autorenew.snooze()
  open.value = false
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    :title="t('item.autorenew.title', { n: due.length }, due.length)"
    :width="520"
    data-testid="autorenew-prompt"
    @update:open="(v: boolean) => !v && autorenew.snooze()"
  >
    <p class="ar__text">{{ t('item.autorenew.text') }}</p>
    <ul class="ar__list">
      <li v-for="o in due" :key="o.hash!" class="ar__item">
        <OfferPhoto
          class="ar__photo"
          :src="offerCardData(o, ctx).photo"
          ratio="4 / 3"
          radius="8px"
        />
        <span class="ar__body">
          <span class="ar__title">{{ o.caption }}</span>
          <span class="ar__when">{{ when(o) }}</span>
        </span>
      </li>
    </ul>
    <p class="ar__hint">{{ t('item.autorenew.hint') }}</p>
    <template #actions>
      <UiButton variant="neutral" @click="later">{{ t('item.autorenew.later') }}</UiButton>
      <UiButton data-testid="autorenew-confirm" @click="renewAll">
        {{ t('item.autorenew.renew', { n: due.length }, due.length) }}
      </UiButton>
    </template>
  </UiDialog>
</template>

<style scoped>
.ar__text {
  color: var(--text2);
  font-size: 15px;
  line-height: 22px;
}

.ar__list {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ar__item {
  padding: 8px;
  border-radius: var(--radius-m);
  background: var(--subtle);
  display: flex;
  align-items: center;
  gap: 12px;
}

.ar__photo {
  width: 56px;
  flex: none;
}

.ar__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ar__title {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ar__when {
  color: var(--text2);
  font-size: 13px;
}

.ar__hint {
  margin-top: 16px;
  color: var(--text3);
  font-size: 12px;
  line-height: 16px;
}
</style>
