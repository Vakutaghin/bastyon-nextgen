<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/blockchain'
import { useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'
import { useHistoryNav } from '@/composables/use-history-nav'
import { useModalStore } from '@/stores/modal-store'
import { useFeedPage } from '../feed/use-feed-page'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Notice } from '../feed/styled'
import PostEditor from './post-editor.vue'

const { t } = useI18n()
const { state, command, dialog } = useFeedPage(true)
const { canBack, go } = useHistoryNav()
const router = useRouter()
const auth = useAuthStore()
const pending = useModalStore().postComposerModal
const owner = auth.getUserAddress
const { video, share } = pending
pending.video = null
pending.share = null
function close() {
  if (canBack.value) go('back')
  else void router.replace({ name: 'home' })
}
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close: hide }"><GlobalSearch @close="hide" /></template>
    <template #actions
      ><OrbitButton variant="soft" @click="close"
        ><ArrowLeft :size="18" />{{ t('header.back') }}</OrbitButton
      ></template
    >
    <PostEditor
      v-if="state.account"
      :key="auth.getUserAddress!"
      page
      :video="owner === auth.getUserAddress ? video : null"
      :share="owner === auth.getUserAddress ? share : null"
      @close="close"
    />
    <SC_Notice v-else
      ><OrbitButton @click="command('signIn')">{{ t('header.signIn') }}</OrbitButton></SC_Notice
    >
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
