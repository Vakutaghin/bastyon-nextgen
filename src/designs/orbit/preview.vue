<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Languages, Moon, Sun, Plus, RotateCcw, Search } from '@lucide/vue'
import CategoryIcon from './categories/category-icon.vue'
import OrbitLoader from './loader/orbit-loader.vue'
import OrbitSkeleton from './loader/orbit-skeleton.vue'
import OrbitButton from './controls/orbit-button.vue'
import OrbitField from './controls/orbit-field.vue'
import OrbitList from './controls/orbit-list.vue'
import OrbitSwitch from './controls/orbit-switch.vue'
import OrbitTooltip from './overlays/orbit-tooltip.vue'
import OrbitMenu from './overlays/orbit-menu.vue'
import AddCategory from './showcase/add-category.vue'
import { useShowcase } from './showcase/use-showcase'
import { SC_Preview, SC_Card, SC_Sample, SC_Themes, SC_Toolbar } from './preview.styled'

const { t, locale } = useI18n()
const {
  dark,
  languages,
  switchLanguage,
  failed,
  query,
  adding,
  categories,
  selected,
  custom,
  toggle,
  add,
} = useShowcase()
function reset() {
  selected.value.clear()
  query.value = ''
}
</script>

<template>
  <SC_Preview>
    <header>
      <h1>Bastyon <span>Orbit</span></h1>
      <OrbitMenu :label="t('language.label')" :items="languages" @select="switchLanguage">
        <Languages :size="19" aria-hidden="true" />{{ locale.toUpperCase() }}
      </OrbitMenu>
      <SC_Themes role="group" :aria-label="t('settings.general.theme')">
        <OrbitButton
          :variant="dark ? 'ghost' : 'primary'"
          :aria-pressed="!dark"
          @click="dark = false"
        >
          <Sun :size="18" aria-hidden="true" />{{ t('settings.general.themeLight') }}
        </OrbitButton>
        <OrbitButton
          :variant="dark ? 'primary' : 'ghost'"
          :aria-pressed="dark"
          @click="dark = true"
        >
          <Moon :size="18" aria-hidden="true" />{{ t('settings.general.themeDark') }}
        </OrbitButton>
      </SC_Themes>
    </header>
    <p v-if="failed" role="alert">{{ t('common.offline') }}</p>
    <main>
      <SC_Sample>
        <div><OrbitLoader /></div>
        <OrbitSkeleton />
      </SC_Sample>
      <SC_Card>
        <SC_Toolbar>
          <h2>
            {{ t('sidebar.categories') }} <span>{{ selected.size }}</span>
          </h2>
          <OrbitTooltip :title="t('sidebar.resetFilter')">
            <OrbitButton variant="ghost" :icon-label="t('sidebar.resetFilter')" @click="reset">
              <RotateCcw :size="19" aria-hidden="true" />
            </OrbitButton>
          </OrbitTooltip>
          <OrbitButton :aria-label="t('sidebar.addCategory')" @click="adding = true">
            <Plus :size="19" aria-hidden="true" /><span>{{ t('sidebar.add') }}</span>
          </OrbitButton>
        </SC_Toolbar>
        <OrbitField
          v-model="query"
          hide-label
          type="search"
          :label="t('bottomNav.search')"
          :placeholder="t('bottomNav.search')"
        >
          <template #prefix><Search :size="19" aria-hidden="true" /></template>
        </OrbitField>
        <OrbitList :items="categories" :label="t('sidebar.categories')">
          <template #default="{ item }">
            <OrbitSwitch
              :model-value="selected.has(item.id)"
              :label="item.label"
              :description="item.tags"
              @update:model-value="toggle(item.id, $event)"
            >
              <template #icon><CategoryIcon :id="item.id" /></template>
            </OrbitSwitch>
          </template>
        </OrbitList>
      </SC_Card>
    </main>
    <AddCategory v-if="adding" v-model:open="adding" :categories="custom" @add="add" />
  </SC_Preview>
</template>
