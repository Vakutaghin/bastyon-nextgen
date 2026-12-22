<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Star } from '@lucide/vue'
import { formatTopReputation } from '@/helpers/common/top-format'
import { usePostScores } from '@/features/posts/rating/use-post-scores'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Actions } from './styled'
const props = defineProps<{ txid: string; userVote?: number }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
const { rows, shares, title, isLoading, isError, refetch } = usePostScores({
  get txid() {
    return props.txid
  },
  get userVote() {
    return props.userVote
  },
  open: true,
})
</script>
<template>
  <OrbitDialog :open="true" :title="title" @update:open="$emit('close')">
    <SC_Actions>
      <p v-if="isLoading" role="status">{{ t('postScores.loading') }}</p>
      <template v-else-if="isError"
        ><p role="alert">{{ t('postScores.error') }}</p>
        <OrbitButton variant="soft" @click="refetch()">{{
          t('postCard.retry')
        }}</OrbitButton></template
      >
      <p v-else-if="!rows.length">{{ t('postScores.empty') }}</p>
      <template v-if="rows.length">
        <div v-for="share in shares" :key="share.stars" class="bar">
          {{ share.stars }}<Star :size="16" fill="currentColor" /><progress
            :value="share.percent"
            max="100"
            :aria-label="t('postScores.starsLabel', { n: share.stars }, share.stars)"
          /><span>{{ share.count }}</span>
        </div>
        <router-link
          v-for="row in rows"
          :key="row.address"
          class="line"
          :to="'/' + encodeURIComponent(row.address)"
          ><span
            >{{ row.name
            }}<small v-if="row.reputation !== null"
              >{{ t('relations.reputation') }} {{ formatTopReputation(row.reputation) }}</small
            ></span
          >{{ row.value }} <Star :size="16"
        /></router-link>
      </template>
    </SC_Actions>
  </OrbitDialog>
</template>
