<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import {
  Search,
  ArrowRight,
  X,
  Hash,
  AtSign,
  Blocks,
  History,
  FileText,
  LayoutGrid,
  Link2,
  Wallet,
} from '@lucide/vue'
import { SEARCH_MAX_LENGTH } from '@/features/search/use-search-input'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitField from '../controls/orbit-field.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import SearchRow from './search-row.vue'
import UserRow from './user-row.vue'
import LinkRow from './link-row.vue'
import { useGlobalSearch } from './use-global-search'
import { SC_Form } from './styled'

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const {
  searchQuery: query,
  waiting,

  setForm,
  focus,
  move,
  resolving,
  onEnter,
  onPaste,
  onKeyUp,
  showResults,
  users,
  apps,
  tags,
  postRows,
  hasAny,
  isLoading,
  failed,
  retry,
  onSelectUser,
  onSelectTag,
  onSelectPost,
  onSelectApp,
  onSeeAll,
  postTitle,
  showRecent,
  recentEntries,
  secondaryFor,
  onSelectRecent,
  onRemoveRecent,
  onClearHistory,
  explorer,
  openExplorer,
} = useGlobalSearch(() => emit('close'))
const icons = {
  tag: Hash,
  user: AtSign,
  query: History,
  app: LayoutGrid,
  block: Blocks,
  tx: Link2,
  address: Wallet,
}
const actions = {
  block: 'search.explorerOpenBlock',
  tx: 'search.explorerOpenTx',
  address: 'search.explorerOpenAddress',
}
function withFocus(action: () => void) {
  action()
  focus()
}
</script>
<template>
  <SC_Form role="search" @submit.prevent="onEnter(query)" @keydown.down="move" @keydown.up="move">
    <div :ref="setForm" class="fields">
      <div class="field">
        <OrbitField
          v-model="query"
          type="search"
          :label="t('search.title')"
          hide-label
          data-autofocus
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="search"
          :placeholder="t('search.placeholder')"
          :maxlength="SEARCH_MAX_LENGTH"
          @paste="onPaste"
          @keyup="onKeyUp"
        >
          <template #prefix><Search :size="18" /></template>
          <template #suffix>
            <OrbitButton
              v-if="query"
              variant="ghost"
              :icon-label="t('a11y.clear')"
              @click="withFocus(() => (query = ''))"
              ><X :size="18"
            /></OrbitButton>
            <OrbitButton
              type="submit"
              :disabled="!query.trim()"
              :busy="resolving"
              :icon-label="t('a11y.search')"
              ><ArrowRight :size="18"
            /></OrbitButton>
          </template>
        </OrbitField>
      </div>
      <section v-if="explorer.length">
        <header>{{ t('search.explorerSection') }}</header>
        <SearchRow
          v-for="s in explorer"
          :key="s.kind"
          :title="t(actions[s.kind])"
          :detail="s.value"
          @click="openExplorer(s)"
          ><template #icon><component :is="icons[s.kind]" :size="19" /></template
        ></SearchRow>
      </section>
      <section v-if="showRecent && query.trim().length < 2">
        <header>
          {{ t('search.recent')
          }}<OrbitButton variant="ghost" @click="withFocus(() => onClearHistory())">{{
            t('search.clear')
          }}</OrbitButton>
        </header>
        <div v-for="entry in recentEntries" :key="entry.kind + ':' + entry.value" class="recent">
          <SearchRow
            :title="entry.label || entry.value"
            :detail="secondaryFor(entry)"
            :image="entry.meta?.avatar || entry.meta?.icon"
            @click="onSelectRecent(entry)"
            ><template #icon><component :is="icons[entry.kind]" :size="18" /></template
          ></SearchRow>
          <OrbitButton
            variant="ghost"
            :icon-label="t('search.removeFromHistory')"
            @click="withFocus(() => onRemoveRecent(entry))"
            ><X :size="17"
          /></OrbitButton>
        </div>
      </section>
      <template v-if="showResults">
        <section v-if="apps.length">
          <header>{{ t('search.apps') }}</header>
          <SearchRow
            v-for="app in apps"
            :key="app.id"
            :title="app.name"
            :image="app.icon"
            :detail="app.description"
            @click="onSelectApp(app)"
          />
        </section>
        <section v-if="users.length">
          <header>
            {{ t('search.tabUsers')
            }}<OrbitButton variant="ghost" data-result @click="onSeeAll('users')">{{
              t('search.seeAll')
            }}</OrbitButton>
          </header>
          <UserRow
            v-for="user in users"
            :key="user.address"
            :user="user"
            @click="onSelectUser(user)"
          />
        </section>
        <section v-if="tags.length">
          <header>
            {{ t('search.tabTags')
            }}<OrbitButton variant="ghost" data-result @click="onSeeAll('tags')">{{
              t('search.seeAll')
            }}</OrbitButton>
          </header>
          <SearchRow
            v-for="tag in tags"
            :key="tag.tag"
            :title="'#' + tag.tag"
            :detail="t('search.postsCount', { n: tag.count }, tag.count)"
            @click="onSelectTag(tag)"
            ><template #icon><Hash :size="18" /></template
          ></SearchRow>
        </section>
        <section v-if="postRows.length">
          <header>
            {{ t('search.tabPosts')
            }}<OrbitButton variant="ghost" data-result @click="onSeeAll('posts')">{{
              t('search.seeAll')
            }}</OrbitButton>
          </header>
          <template v-for="{ p, link, description } in postRows" :key="p.txid || p.hash">
            <LinkRow v-if="link" :link="link" @click="onSelectPost(p)" />
            <SearchRow v-else :title="postTitle(p)" :detail="description" @click="onSelectPost(p)"
              ><template #icon><FileText :size="18" /></template
            ></SearchRow>
          </template>
        </section>
        <OrbitSkeleton v-if="isLoading && !hasAny" :rows="1" />
        <p v-else-if="failed" role="alert">
          {{ t('profile.searchError') }}
          <OrbitButton variant="ghost" @click="retry">{{ t('postCard.retry') }}</OrbitButton>
        </p>
        <p v-else-if="!hasAny && !explorer.length" role="status">{{ t('search.noResults') }}</p>
      </template>
      <p v-else-if="waiting && !explorer.length" role="status">{{ t('search.searching') }}</p>
      <p v-else-if="!query.trim() && !showRecent">{{ t('search.hint') }}</p>
    </div>
  </SC_Form>
</template>
