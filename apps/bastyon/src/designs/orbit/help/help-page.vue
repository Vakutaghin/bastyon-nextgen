<script setup lang="ts">
import { computed } from 'vue'
import { ArrowLeft, Home, Link, ListTree, Star, Highlighter } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useHelpPage } from '@/features/help/use-help-page'
import { useHelpStore } from '@/stores/help-store'
import { useViewport } from '@/composables/use-viewport'
import OrbitShell from '../layout/orbit-shell.vue'
import GlobalSearch from '../search/global-search.vue'
import FeedFilters from '../feed/feed-filters.vue'
import OrbitButton from '../controls/orbit-button.vue'
import { useFeedPage } from '../feed/use-feed-page'
import { SC_Notice } from '../feed/styled'
import HelpArticle from './help-article.vue'
import HelpNavigator from './help-navigator.vue'
import HelpHome from './help-home.vue'
import { SC_Workspace, SC_Tools } from './styled'

const { state, command, dialog } = useFeedPage(true)
const { t } = useI18n()
const { isTablet: narrow } = useViewport()
const help = useHelpStore()
const { library, failed, retry, topic, topicId, highlighted, clearHighlight, copyLink } =
  useHelpPage()
const favorite = computed(() => !!topic.value && help.isFavorite(topic.value.id))
const navVisible = computed(() => (narrow.value ? !topicId.value : !help.navHidden))
</script>
<template>
  <OrbitShell :state="state" @command="command">
    <template #search="{ close }"><GlobalSearch @close="close" /></template>
    <template #actions>
      <SC_Tools v-if="library && !failed">
        <OrbitButton
          v-if="topicId"
          variant="ghost"
          :icon-label="t(narrow ? 'help.toolbar.toNavigator' : 'help.toolbar.home')"
          :title="t(narrow ? 'help.toolbar.toNavigator' : 'help.toolbar.home')"
          @click="$router.push('/help')"
        >
          <ArrowLeft v-if="narrow" :size="20" /><Home v-else :size="20" />
        </OrbitButton>
        <OrbitButton
          v-if="!narrow"
          :icon-label="t(help.navHidden ? 'help.toolbar.showNav' : 'help.toolbar.hideNav')"
          :title="t(help.navHidden ? 'help.toolbar.showNav' : 'help.toolbar.hideNav')"
          :aria-expanded="navVisible"
          :variant="navVisible ? 'soft' : 'ghost'"
          @click="help.setNavHidden(!help.navHidden)"
        >
          <ListTree :size="20" />
        </OrbitButton>
        <OrbitButton
          v-if="highlighted"
          :icon-label="t('help.toolbar.clearHighlight')"
          :title="t('help.toolbar.clearHighlight')"
          variant="soft"
          @click="clearHighlight"
          ><Highlighter :size="19"
        /></OrbitButton>
        <OrbitButton
          v-if="topic"
          :icon-label="t(favorite ? 'help.toolbar.removeFavorite' : 'help.toolbar.addFavorite')"
          :title="t(favorite ? 'help.toolbar.removeFavorite' : 'help.toolbar.addFavorite')"
          :aria-pressed="favorite"
          variant="ghost"
          @click="help.toggleFavorite(topic.id)"
        >
          <Star :size="20" :fill="favorite ? 'currentColor' : 'none'" />
        </OrbitButton>
        <OrbitButton
          v-if="topic || !topicId"
          variant="ghost"
          :icon-label="t('help.toolbar.copyLink')"
          :title="t('help.toolbar.copyLink')"
          @click="copyLink"
          ><Link :size="19"
        /></OrbitButton>
      </SC_Tools>
    </template>
    <SC_Notice v-if="failed"
      >{{ t('help.loadFailed') }}
      <OrbitButton @click="retry">{{ t('help.retry') }}</OrbitButton></SC_Notice
    >
    <SC_Notice v-else-if="!library" role="status">{{ t('help.loading') }}</SC_Notice>
    <template v-else>
      <SC_Workspace :data-split="navVisible && !narrow">
        <HelpHome v-if="narrow && !topicId" :library="library" compact />
        <HelpNavigator v-if="navVisible" />
        <HelpArticle v-if="topic" :key="topic.id" :topic="topic" :library="library" />
        <SC_Notice v-else-if="topicId">
          {{ t('help.notFound') }}
          <OrbitButton @click="$router.push('/help')">{{ t('help.toHome') }}</OrbitButton>
        </SC_Notice>
        <HelpHome v-else-if="!narrow" :library="library" />
      </SC_Workspace>
    </template>
    <FeedFilters v-if="dialog" :section="dialog" @close="dialog = undefined" />
  </OrbitShell>
</template>
