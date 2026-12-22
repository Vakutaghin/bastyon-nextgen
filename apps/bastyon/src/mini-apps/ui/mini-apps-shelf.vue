<template>
  <SC_Shelf v-if="visible" aria-labelledby="services-shelf-title">
    <SC_ShelfHead>
      <SC_ShelfHeadText>
        <SC_ShelfTitle id="services-shelf-title">
          <AppstoreOutlined />
          {{ t('miniapps.shelfTitle') }}
        </SC_ShelfTitle>
        <SC_ShelfHint>{{ t('miniapps.shelfHint') }}</SC_ShelfHint>
      </SC_ShelfHeadText>
      <SC_ShelfAll type="button" @click="openCatalog">
        {{ t('miniapps.shelfAll') }}
        <RightOutlined />
      </SC_ShelfAll>
      <SC_ShelfClose
        type="button"
        :title="t('miniapps.shelfHide')"
        :aria-label="t('miniapps.shelfHide')"
        @click="hide"
      >
        <CloseOutlined />
      </SC_ShelfClose>
    </SC_ShelfHead>

    <SC_ShelfRow>
      <template v-if="apps">
        <SC_ShelfTile
          v-for="app in apps"
          :key="app.id"
          type="button"
          :title="app.description || app.name"
          @click="open(app)"
        >
          <SC_ShelfIcon>
            <img
              v-if="app.icon && !brokenIcons.has(app.id)"
              :src="app.icon"
              alt=""
              loading="lazy"
              @error="brokenIcons.add(app.id)"
            />
            <template v-else>{{ initials(app.name) }}</template>
          </SC_ShelfIcon>
          <SC_ShelfName>{{ app.name }}</SC_ShelfName>
        </SC_ShelfTile>
      </template>
      <template v-else>
        <SC_ShelfTile v-for="n in 6" :key="n" type="button" disabled aria-hidden="true">
          <SC_ShelfIcon class="skeleton" />
        </SC_ShelfTile>
      </template>
    </SC_ShelfRow>
  </SC_Shelf>
</template>

<script setup lang="ts">
import { barteronPin } from '../catalog/resolve-visible-apps'
import { previewBarteron } from '../registry/barteron'
import { useServicesShelf } from '@/features/feed/use-services-shelf'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { AppstoreOutlined, CloseOutlined, RightOutlined } from '@/components/icons'
import { useAppsStore } from '@/mini-apps/store/apps-store'
import type { RemoteAppEntry } from '@/mini-apps/registry/remote-registry'
import {
  SC_Shelf,
  SC_ShelfHead,
  SC_ShelfHeadText,
  SC_ShelfTitle,
  SC_ShelfHint,
  SC_ShelfAll,
  SC_ShelfClose,
  SC_ShelfRow,
  SC_ShelfTile,
  SC_ShelfIcon,
  SC_ShelfName,
} from './mini-apps-shelf.styled'

/**
 * Полка «Сервисы» над лентой: популярные мини-приложения в один ряд. Кнопка
 * мини-приложений в меню незаметна, а здесь сразу видно, что за ней —
 * радио, видео, игры. Скрывается крестиком, вернуть — внизу страницы «Сервисы».
 */

const router = useRouter()
const { t } = useI18n()
const appsStore = useAppsStore()
const { apps, visible, brokenIcons, initials, hide } = useServicesShelf()
function open(entry: RemoteAppEntry): void {
  if (!(previewBarteron && entry.id === barteronPin.id) && !appsStore.installFromRemoteEntry(entry))
    return
  void router.push(`/app/${encodeURIComponent(entry.id)}`)
}

function openCatalog(): void {
  void router.push('/miniapps')
}
</script>
