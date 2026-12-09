<template>
  <SC_Dropdown v-anchored="{ ...FIELD_LIST, offset: 6 }" @mousedown.prevent>
    <!-- Эксплорер: если запрос похож на высоту/хеш/адрес — сразу предлагаем
         открыть его в блок-эксплорере, не дожидаясь поисковых RPC. Для 64-hex
         (block-hash ИЛИ txid различить локально нельзя) показываем оба пункта. -->
    <SC_DropdownSection v-if="explorerSuggestions.length">
      <SC_DropdownSectionHeader>{{ t('search.explorerSection') }}</SC_DropdownSectionHeader>
      <SC_DropdownItem
        v-for="s in explorerSuggestions"
        :key="s.kind + ':' + s.value"
        @click="onSelectExplorer(s)"
      >
        <SC_RecentIcon>{{ s.icon }}</SC_RecentIcon>
        <SC_ItemBody>
          <SC_ItemPrimary>{{ s.label }}</SC_ItemPrimary>
          <SC_ItemSecondary>{{ s.display }}</SC_ItemSecondary>
        </SC_ItemBody>
      </SC_DropdownItem>
    </SC_DropdownSection>

    <!-- Recent: показывается, когда запрос короче порога (или пуст), но
         история не пуста. Это паритет со старым меню: dropdown сразу
         даёт что-то полезное, не только после первого ввода. -->
    <SC_DropdownSection v-if="showRecent">
      <SC_DropdownSectionHeader>
        {{ t('search.recent') }}
        <SC_RecentClearButton type="button" @click="onClearHistory">
          {{ t('search.clear') }}
        </SC_RecentClearButton>
      </SC_DropdownSectionHeader>
      <SC_DropdownItem
        v-for="entry in recentEntries"
        :key="entry.kind + ':' + entry.value"
        @click="onSelectRecent(entry)"
      >
        <SC_Avatar v-if="entry.kind === 'user' && entry.meta?.avatar">
          <img
            :src="entry.meta.avatar"
            :alt="entry.label || entry.value"
            loading="lazy"
            decoding="async"
          />
        </SC_Avatar>
        <SC_RecentIcon v-else>
          {{ iconForKind(entry.kind) }}
        </SC_RecentIcon>
        <SC_ItemBody>
          <SC_ItemPrimary>{{ entry.label || entry.value }}</SC_ItemPrimary>
          <SC_ItemSecondary v-if="secondaryFor(entry)">
            {{ secondaryFor(entry) }}
          </SC_ItemSecondary>
        </SC_ItemBody>
        <SC_RecentRemoveButton
          type="button"
          :aria-label="t('search.removeFromHistory')"
          @click.stop="onRemoveRecent(entry)"
        >
          ×
        </SC_RecentRemoveButton>
      </SC_DropdownItem>
    </SC_DropdownSection>

    <template v-if="showResults">
      <SC_LoadingHint v-if="isLoading && !hasAny"> {{ t('search.searching') }} </SC_LoadingHint>

      <SC_EmptyHint v-else-if="!hasAny && !explorerSuggestions.length">
        {{ t('search.noResults') }}
      </SC_EmptyHint>

      <template v-else>
        <SC_DropdownSection v-if="apps.length">
          <SC_DropdownSectionHeader> {{ t('search.apps') }} </SC_DropdownSectionHeader>
          <SC_DropdownItem v-for="a in apps" :key="a.id" @click="onSelectApp(a)">
            <SC_Avatar>
              <img v-if="a.icon" :src="a.icon" :alt="a.name" loading="lazy" decoding="async" />
              <template v-else>{{ initialOfApp(a.name) }}</template>
            </SC_Avatar>
            <SC_ItemBody>
              <SC_ItemPrimary>{{ a.name }}</SC_ItemPrimary>
              <SC_ItemSecondary v-if="a.description">
                {{ truncate(a.description, 100) }}
              </SC_ItemSecondary>
            </SC_ItemBody>
          </SC_DropdownItem>
        </SC_DropdownSection>

        <SC_DropdownSection v-if="users.length">
          <SC_DropdownSectionHeader>
            {{ t('search.tabUsers') }}
            <SC_DropdownSeeAll @click="onSeeAll('users')">{{
              t('search.seeAll')
            }}</SC_DropdownSeeAll>
          </SC_DropdownSectionHeader>
          <SC_DropdownItem v-for="u in users" :key="u.address" @click="onSelectUser(u)">
            <UserMark :mark="userMarkOf(u.address, u)" :size="14">
              <SC_Avatar>
                <img
                  v-if="avatarOf(u)"
                  :src="avatarOf(u)!"
                  :alt="u.name || u.address"
                  loading="lazy"
                  decoding="async"
                />
                <template v-else>{{ initialOf(u) }}</template>
              </SC_Avatar>
            </UserMark>
            <SC_ItemBody>
              <SC_ItemPrimary>{{ u.name || u.address }}</SC_ItemPrimary>
              <SC_ItemSecondary v-if="reputationOf(u)">{{ reputationOf(u) }}</SC_ItemSecondary>
            </SC_ItemBody>
          </SC_DropdownItem>
        </SC_DropdownSection>

        <SC_DropdownSection v-if="tags.length">
          <SC_DropdownSectionHeader>
            {{ t('search.tabTags') }}
            <SC_DropdownSeeAll @click="onSeeAll('tags')">{{
              t('search.seeAll')
            }}</SC_DropdownSeeAll>
          </SC_DropdownSectionHeader>
          <SC_DropdownItem v-for="tag in tags" :key="tag.tag" @click="onSelectTag(tag)">
            <SC_ItemBody>
              <SC_ItemPrimary>
                #{{ tag.tag }}
                <SC_TagCount>{{ tag.count }}</SC_TagCount>
              </SC_ItemPrimary>
            </SC_ItemBody>
          </SC_DropdownItem>
        </SC_DropdownSection>

        <SC_DropdownSection v-if="posts.length">
          <SC_DropdownSectionHeader>
            {{ t('search.tabPosts') }}
            <SC_DropdownSeeAll @click="onSeeAll('posts')">{{
              t('search.seeAll')
            }}</SC_DropdownSeeAll>
          </SC_DropdownSectionHeader>
          <SC_DropdownItem
            v-for="{ p, link, description } in postRows"
            :key="p.txid || p.hash"
            @click="onSelectPost(p)"
          >
            <SC_ItemBody>
              <SearchPostLinkLabel v-if="link" :link="link" />
              <SC_ItemPrimary v-else>{{ postTitle(p) }}</SC_ItemPrimary>
              <SC_ItemSecondary v-if="description">{{
                truncate(description, 100)
              }}</SC_ItemSecondary>
            </SC_ItemBody>
          </SC_DropdownItem>
        </SC_DropdownSection>
      </template>
    </template>
  </SC_Dropdown>
</template>

<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import { MIN_QUERY_LENGTH } from '@/composables/use-search-query'
import { safeDecode } from '@/composables/use-feed'
import { FIELD_LIST, vAnchored } from '@/components/ui-core/anchored'
import UserMark from '@/components/user-mark'
import { userMarkOf } from '@/services/user-marks'
import {
  explorerRouteSuggestions,
  type ExplorerEntityKind,
} from '@/pages/block-explorer-page/components/explorer-search/use-explorer-search'
import { recordVisit } from '@/pages/block-explorer-page/components/shared/use-search-history'
import { shortenHash } from '@/pages/block-explorer-page/components/shared/format-explorer'
import { searchUserReputation } from '@/pages/search-page/search-user-reputation'
import { useSearchResults } from './use-search-results'
import { searchPostLink } from './search-post-link'
import SearchPostLinkLabel from './search-post-link-label.vue'
import { useSearchRecent } from './use-search-recent'
import { useSearchNavigation } from './use-search-navigation'
import {
  SC_Dropdown,
  SC_DropdownSection,
  SC_DropdownSectionHeader,
  SC_DropdownSeeAll,
  SC_DropdownItem,
  SC_Avatar,
  SC_ItemBody,
  SC_ItemPrimary,
  SC_ItemSecondary,
  SC_TagCount,
  SC_EmptyHint,
  SC_LoadingHint,
  SC_RecentClearButton,
  SC_RecentRemoveButton,
  SC_RecentIcon,
} from './styled'

const props = defineProps<{
  /** Debounced query — НЕ сырое значение из инпута. */
  query: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

const { t } = useI18n()
const router = useRouter()
const queryRef = toRef(props, 'query')

const showResults = computed(() => props.query.length >= MIN_QUERY_LENGTH)

const { users, tags, posts, apps, isLoading, hasAny } = useSearchResults(queryRef)

const postRows = computed(() =>
  posts.value.map((p) => {
    const link = searchPostLink(p)
    const caption = safeDecode(p.c || '').trim()
    const message = safeDecode(p.m || '').trim()
    return { p, link, description: !link && caption && caption !== message ? message : '' }
  })
)

function reputationOf(user: { reputation?: number }): string {
  const value = searchUserReputation(user)
  return value === null ? '' : t('search.reputation', { n: value })
}

interface ExplorerSuggestion {
  kind: ExplorerEntityKind
  icon: string
  label: string
  value: string
  display: string
  to: RouteLocationRaw
}

const EXPLORER_META: Record<ExplorerEntityKind, { icon: string; labelKey: string }> = {
  block: { icon: '🧊', labelKey: 'search.explorerOpenBlock' },
  tx: { icon: '🔗', labelKey: 'search.explorerOpenTx' },
  address: { icon: '📍', labelKey: 'search.explorerOpenAddress' },
}

// Локальная классификация запроса (без сети). Маршруты считает
// explorerRouteSuggestions; здесь только presentation — иконка/лейбл/превью.
const explorerSuggestions = computed<ExplorerSuggestion[]>(() =>
  explorerRouteSuggestions(props.query).map((s) => {
    const meta = EXPLORER_META[s.kind]
    return {
      kind: s.kind,
      icon: meta.icon,
      label: t(meta.labelKey),
      value: s.value,
      display:
        s.kind === 'block' && /^\d+$/.test(s.value) ? `#${s.value}` : shortenHash(s.value, 10, 8),
      to: { name: s.routeName, params: { [s.paramKey]: s.value } },
    }
  })
)

function onSelectExplorer(s: ExplorerSuggestion): void {
  recordVisit(s.value, s.kind)
  emit('close')
  router.push(s.to)
}

const emitClose = () => emit('close')
const {
  recentEntries,
  showRecent,
  iconForKind,
  secondaryFor,
  onSelectRecent,
  onRemoveRecent,
  onClearHistory,
} = useSearchRecent(router, showResults, emitClose)

const {
  onSelectUser,
  onSelectTag,
  onSelectPost,
  onSelectApp,
  onSeeAll,
  initialOf,
  avatarOf,
  initialOfApp,
  postTitle,
  truncate,
} = useSearchNavigation(router, queryRef, emitClose)
</script>
