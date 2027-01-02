<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Bookmark, Play, Search, Film } from '@lucide/vue'
import { formatDuration } from '@/services/media/media-post'
import { tabs, useTv, columns } from './use-tv'
import TvPlayer from './tv-player.vue'
import { SC_Tv } from './styled'

const { t } = useI18n()
const logo = '/img/bastyon_logo_white.svg'
const {
  tab,
  search,
  choose,
  submit,
  playing,
  play,
  close,
  watched,
  clearHistory,
  toggle,
  ids,
  hero,
  grid,
  enabled,
  loading,
  error,
  hasMore,
  more,
  emptyKey,
} = useTv()
function hideBroken(event: Event) {
  if (event.target instanceof HTMLImageElement) event.target.hidden = true
}
</script>

<template>
  <SC_Tv>
    <header :inert="!!playing">
      <div class="brand"><img :src="logo" alt="Bastyon" /><b>TV</b></div>
      <nav>
        <button
          v-for="{ id, icon } in tabs"
          :key="id"
          data-row="0"
          :aria-current="tab === id ? 'page' : undefined"
          @click="choose(id)"
        >
          <component :is="icon" />{{ t('tv.' + id) }}
        </button>
      </nav>
    </header>
    <main class="catalog" :inert="!!playing">
      <form v-if="tab === 'search'" @submit.prevent="submit">
        <input
          v-model="search"
          data-row="1"
          type="search"
          enterkeyhint="search"
          :aria-label="t('tv.prompt')"
          :placeholder="t('tv.prompt')"
          maxlength="180"
        />
        <button class="primary" data-row="1"><Search />{{ t('tv.search') }}</button>
      </form>
      <section v-if="hero" class="hero">
        <div class="art">
          <Film />
          <img v-if="hero.cover" :key="hero.cover" :src="hero.cover" alt="" @error="hideBroken" />
        </div>
        <div class="summary">
          <div class="metadata">
            {{ hero.artist }}
            <span v-if="hero.duration"> &middot; {{ formatDuration(hero.duration) }}</span>
          </div>
          <h1>{{ hero.title || t('videoPlayer.defaultTitle') }}</h1>
          <div class="actions">
            <button data-row="1" data-first class="primary" @click="play(hero)">
              <Play fill="currentColor" />{{ t('tv.watch') }}
            </button>
            <button
              data-row="1"
              :aria-label="t(ids.has(hero.id) ? 'tv.remove' : 'tv.add')"
              :aria-pressed="ids.has(hero.id)"
              @click="toggle(hero)"
            >
              <Bookmark :fill="ids.has(hero.id) ? 'currentColor' : 'none'" />
            </button>
          </div>
        </div>
      </section>
      <div v-if="grid.length" class="heading">
        <h2>{{ t('tv.' + tab) }}</h2>
      </div>
      <div class="grid">
        <button
          v-for="(film, index) in grid"
          :key="film.id"
          class="card"
          :data-row="2 + Math.floor(index / columns)"
          :data-first="!hero && index === 0 ? '' : undefined"
          @click="play(film)"
        >
          <span class="art">
            <Film />
            <img
              v-if="film.cover"
              :key="film.cover"
              loading="lazy"
              :src="film.cover"
              alt=""
              @error="hideBroken"
            />
            <span v-if="film.duration" class="duration">{{ formatDuration(film.duration) }}</span>
            <span v-if="ids.has(film.id)" class="flag" :aria-label="t('tv.saved')"
              ><Bookmark fill="currentColor"
            /></span>
          </span>
          <strong>{{ film.title || t('videoPlayer.defaultTitle') }}</strong>
          <small>{{ film.artist }}</small>
        </button>
      </div>
      <div v-if="tab === 'history' && grid.length" class="status">
        <button :data-row="2 + Math.ceil(grid.length / columns)" @click="clearHistory">
          {{ t('tv.clear') }}
        </button>
      </div>
      <div v-if="enabled" class="status" role="status">
        <span v-if="loading">{{ t('tv.loading') }}...</span>
        <template v-else-if="error || hasMore">
          <span v-if="error">{{ t('tv.failed') }}</span>
          <button class="more" :data-row="2 + Math.ceil(grid.length / columns)" @click="more">
            {{ t(error ? 'tv.retry' : 'tv.more') }}
          </button>
        </template>
        <span v-else-if="!hero && !grid.length">{{ t(emptyKey) }}</span>
      </div>
      <div v-else-if="tab !== 'search' && !grid.length" class="status">{{ t(emptyKey) }}</div>
    </main>
    <TvPlayer
      v-if="playing"
      :film="playing"
      :saved="ids.has(playing.id)"
      @toggle="toggle(playing)"
      @watched="watched(playing)"
      @close="close"
    />
  </SC_Tv>
</template>
