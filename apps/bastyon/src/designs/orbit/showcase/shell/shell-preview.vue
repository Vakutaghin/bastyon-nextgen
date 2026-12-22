<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowUpRight, ChevronRight, Languages, Plus, Search, Settings } from '@lucide/vue'
import OrbitShell from '../../layout/orbit-shell.vue'
import ShellSearch from '../../layout/shell-search.vue'
import OrbitButton from '../../controls/orbit-button.vue'
import OrbitMenu from '../../overlays/orbit-menu.vue'
import OrbitDialog from '../../overlays/orbit-dialog.vue'
import OrbitSwitch from '../../controls/orbit-switch.vue'
import OrbitList from '../../controls/orbit-list.vue'
import CategoryIcon from '../../categories/category-icon.vue'
import AddCategory from '../add-category.vue'
import { messages } from './messages'
import { useShellPreview } from './use-shell-preview'
import { SC_Panel, SC_Stack, SC_Create } from '../../layout/panels.styled'
import { SC_Hero } from './styled'
const { t, locale } = useI18n()
const { t: demo } = useI18n({ useScope: 'local', messages })
const {
  state,
  authors,
  tags,
  current,
  notice,
  command,
  query,
  history,
  recent,
  suggestions,
  term,
  results,
  remove,
  search,
  choose,
  dark,
  languages,
  switchLanguage,
  failed,
  adding,
  categories,
  custom,
  selected,
  toggle,
  add,
} = useShellPreview()
</script>

<template>
  <OrbitShell :state="state" @command="command">
    <template #actions>
      <SC_Create v-if="current === 'feed'">
        <OrbitButton :aria-label="t('postCard.createPost')" @click="command('compose')"
          ><Plus :size="19" /><span>{{ t('postCard.createPost') }}</span></OrbitButton
        >
      </SC_Create>
    </template>
    <template #account>
      <OrbitMenu :label="t('language.label')" :items="languages" @select="switchLanguage"
        ><Languages :size="18" /> {{ locale.toUpperCase() }}</OrbitMenu
      >
    </template>
    <template #search="{ close }">
      <ShellSearch
        v-model="query"
        :items="suggestions"
        :recent="recent"
        @select="
          (value) => {
            close()
            choose(value)
          }
        "
        @submit="
          (value) => {
            close()
            search(value)
          }
        "
        @clear="history = []"
        @remove="remove"
      />
    </template>
    <template #right>
      <SC_Stack>
        <SC_Panel>
          <header>
            <h2>{{ t('sidebar.recommendedUsers') }}</h2>
            <OrbitButton
              variant="ghost"
              :icon-label="t('sidebarData.tabs.topAccounts')"
              @click="command('topAccounts')"
              ><ArrowUpRight :size="19"
            /></OrbitButton>
          </header>
          <button
            v-for="author in authors"
            :key="author.name"
            class="row"
            type="button"
            @click="choose('user:' + author.name)"
          >
            <b>{{ author.name[0] }}</b
            ><span
              >{{ author.name }}<small>{{ author.topic }}</small></span
            ><ChevronRight :size="17" />
          </button>
        </SC_Panel>
        <SC_Panel>
          <h2>{{ t('sidebar.trendingTags') }}</h2>
          <div class="tags">
            <button
              v-for="c in categories.slice(2, 10)"
              :key="c.id"
              type="button"
              @click="search(c.tags.split(' ')[0]!)"
            >
              {{ c.tags.split(' ')[0] }}
            </button>
          </div>
        </SC_Panel>
      </SC_Stack>
    </template>
    <SC_Stack>
      <p v-if="failed" role="alert">{{ t('common.offline') }}</p>
      <SC_Hero v-if="current === 'feed'">
        <small>{{ demo('demo') }}</small>
        <h2>Bastyon Orbit</h2>
        <OrbitButton variant="soft" @click="command('settings')"
          ><Settings :size="17" />{{ t('settings.title') }}</OrbitButton
        >
        <div aria-hidden="true"><i /><i /><b /></div>
      </SC_Hero>
      <SC_Panel v-if="current === 'settings'">
        <OrbitMenu :label="t('language.label')" :items="languages" @select="switchLanguage"
          ><Languages :size="18" /> {{ t('language.label') }} -
          {{ locale.toUpperCase() }}</OrbitMenu
        >
        <OrbitSwitch v-model="dark" :label="t('settings.general.themeDark')" />
        <OrbitSwitch
          :label="t('settings.general.pageWidthFull')"
          :model-value="state.width === 'full'"
          @update:model-value="command('pageWidth')"
        />
      </SC_Panel>
      <SC_Panel v-else-if="current === 'search'">
        <h2>{{ t('search.queryTitle', { query: term }) }}</h2>
        <OrbitList :items="results" :label="t('search.title')">
          <template #default="{ item }">
            <button
              v-if="!item.id.startsWith('category:')"
              type="button"
              class="row"
              @click="choose(item.id)"
            >
              <Search :size="19" />{{ item.label }}<ChevronRight :size="18" />
            </button>
            <div v-else>
              <h3>{{ item.label }}</h3>
              <div class="tags">
                <button
                  v-for="tag in item.detail?.split(' ')"
                  :key="tag"
                  type="button"
                  @click="search(tag)"
                >
                  {{ tag }}
                </button>
              </div>
            </div>
          </template>
          <template #empty>{{ t('search.noResults') }}</template>
        </OrbitList>
      </SC_Panel>
      <SC_Panel v-else-if="current === 'tags'">
        <h2>{{ t('search.tabTags') }}</h2>
        <div class="tags">
          <button v-for="tag in tags" :key="tag" type="button" @click="search(tag)">
            {{ tag }}
          </button>
        </div>
      </SC_Panel>
      <SC_Panel v-else-if="['feed', 'profile', 'categories'].includes(current)">
        <header>
          <h2>{{ t('sidebar.categories') }}</h2>
          <OrbitButton variant="soft" :icon-label="t('sidebar.addCategory')" @click="adding = true"
            ><Plus :size="18"
          /></OrbitButton>
        </header>
        <OrbitList :items="categories" :label="t('sidebar.categories')">
          <template #default="{ item }"
            ><OrbitSwitch
              :model-value="selected.has(item.id)"
              :label="item.label"
              :description="item.tags"
              @update:model-value="toggle(item.id, $event)"
            >
              <template #icon><CategoryIcon :id="item.id" /></template> </OrbitSwitch
          ></template>
        </OrbitList>
      </SC_Panel>
      <SC_Panel v-else>
        <h2>{{ demo('demo') }}</h2>
        <p>{{ demo('pending') }}</p>
        <OrbitButton variant="soft" @click="command('feed')">{{ t('bottomNav.home') }}</OrbitButton>
      </SC_Panel>
    </SC_Stack>
    <AddCategory v-if="adding" v-model:open="adding" :categories="custom" @add="add" />
    <OrbitDialog :open="!!notice" :title="notice" @update:open="notice = ''">{{
      demo('pending')
    }}</OrbitDialog>
  </OrbitShell>
</template>
