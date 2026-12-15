<script setup lang="ts">
import { useTemplateRef, watch, ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeft, ChevronRight, LayoutGrid, X } from '@lucide/vue'
import { useServicesShelf } from '@/features/feed/use-services-shelf'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import OrbitButton from '../controls/orbit-button.vue'
import { SC_Shelf } from './aside.styled'

const { t } = useI18n()
const { apps, visible, brokenIcons, initials, hide } = useServicesShelf()
const tiles = computed(() =>
  apps.value
    ?.filter((app) => app.id !== '.' && app.id !== '..')
    .map((app) => ({
      ...app,
      icon: safeHttpImageUrl(app.icon),
    }))
)

const row = useTemplateRef<HTMLDivElement>('row')
const left = ref(false)
const right = ref(false)
function measure() {
  const el = row.value
  if (!el) return
  left.value = el.scrollLeft > 1
  right.value = el.scrollWidth - el.clientWidth - el.scrollLeft > 1
}
function move(side: 1 | -1) {
  const el = row.value
  if (el)
    el.scrollBy({
      left: side * el.clientWidth * 0.8,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
}
watch(
  [row, tiles],
  ([el], _, cleanup) => {
    if (!el) return
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    cleanup(() => observer.disconnect())
  },
  { flush: 'post' }
)
</script>
<template>
  <SC_Shelf v-if="visible && (!tiles || tiles.length)" aria-labelledby="services-shelf-title">
    <header>
      <h2 id="services-shelf-title"><LayoutGrid :size="18" />{{ t('miniapps.shelfTitle') }}</h2>
      <div v-if="left || right" class="steps">
        <OrbitButton
          variant="ghost"
          :icon-label="t('media.previous')"
          :disabled="!left"
          @click="move(-1)"
          ><ChevronLeft :size="17"
        /></OrbitButton>
        <OrbitButton
          variant="ghost"
          :icon-label="t('media.next')"
          :disabled="!right"
          @click="move(1)"
          ><ChevronRight :size="17"
        /></OrbitButton>
      </div>
      <RouterLink to="/miniapps"
        >{{ t('miniapps.shelfAll') }}<ChevronRight :size="16"
      /></RouterLink>
      <OrbitButton
        variant="ghost"
        :icon-label="t('miniapps.shelfHide')"
        :title="t('miniapps.shelfHide')"
        @click="hide"
        ><X :size="17"
      /></OrbitButton>
    </header>
    <div ref="row" @scroll="measure" class="tiles" :aria-busy="!tiles">
      <template v-if="tiles">
        <RouterLink
          v-for="app in tiles"
          :key="app.id"
          :to="'/app/' + encodeURIComponent(app.id) + '?from=shelf'"
          :title="app.description || app.name"
        >
          <b aria-hidden="true"
            ><img
              v-if="app.icon && !brokenIcons.has(app.id)"
              :src="app.icon"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
              @error="brokenIcons.add(app.id)"
            /><template v-else>{{ initials(app.name) }}</template></b
          >
          <span>{{ app.name }}</span>
        </RouterLink>
      </template>
      <template v-else
        ><div v-for="i in 8" :key="i" aria-hidden="true"><b /></div
      ></template>
    </div>
  </SC_Shelf>
</template>
