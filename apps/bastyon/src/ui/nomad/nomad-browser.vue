<template>
  <SC_Nomad>
    <div class="tabs" role="group" aria-label="NomadNet">
      <button
        v-for="id in rns.offlineNomad ? tabs.slice(0, 3) : tabs"
        :key="id"
        type="button"
        :aria-pressed="tab === id"
        @click="tab = id"
      >
        {{ label(id) }}
      </button>
    </div>
    <small v-if="rns.offlineNomad">{{ errorText('rns_not_running') }}</small>
    <p v-if="unsaved" class="error">{{ label('unsaved') }}</p>
    <div v-if="prompt" class="stack panel" role="alert">
      <strong>{{ prompt.path.split('/').pop() }}</strong>
      <small
        >{{ label('size') }} &middot; {{ label('free') }}
        {{ free === null ? '...' : Math.floor(free / 1048576) + ' MiB' }}</small
      >
      <div class="actions">
        <button class="primary" :disabled="!free" @click="download(prompt.node, prompt.path)">
          {{ label('download') }}
        </button>
        <button @click="cancel">{{ label('cancel') }}</button>
      </div>
    </div>
    <div v-if="downloading" class="row">
      <span class="grow"
        >{{ t('mesh.rns.nomad.downloading', { name: downloading }) }}{{ percentText }}</span
      >
      <button @click="cancel">{{ label('cancel') }}</button>
    </div>
    <div v-if="retry" class="actions">
      <button @click="ask(retry)">{{ label('retry') }} {{ retry.path }}</button>
    </div>
    <div v-show="tab === 'sites'" class="stack">
      <form class="row" @submit.prevent="openByAddress">
        <input
          class="control grow"
          v-model="addressInput"
          :placeholder="label('addressPlaceholder')"
          :aria-label="label('byAddress')"
          autocomplete="off"
          spellcheck="false"
        />
        <button class="primary" :disabled="typed?.kind !== 'page'">{{ label('open') }}</button>
      </form>
      <div class="row" v-if="current">
        <button :disabled="!history.length" @click="back">{{ label('back') }}</button>
        <button :disabled="!future.length" @click="move(false)">{{ label('forward') }}</button>
        <button :disabled="loading || rns.offlineNomad" @click="reload">
          {{ label('reload') }}
        </button>
        <button @click="bookmark(current)">
          {{
            label(
              library.bookmarks.some((v) => urlOf(v) === urlOf(current!))
                ? 'unbookmark'
                : 'bookmark'
            )
          }}
        </button>
        <button @click="copy(urlOf(current), label('copied'))">{{ label('copy') }}</button>
        <button @click="edit(current.node)">{{ label('settings') }}</button>
        <button @click="close">{{ label('close') }}</button>
      </div>
      <div v-if="selected" class="panel stack">
        <code>{{ selected }}</code>
        <div class="row">
          <input
            class="control grow"
            v-model="prefs.name"
            :placeholder="label('localName')"
            maxlength="80"
          />
          <UiSelect
            v-model:value="prefs.trust"
            :aria-label="label('settings')"
            :options="
              ['normal', 'trusted', 'ignored'].map((value) => ({ value, label: label(value) }))
            "
          />
        </div>
        <label
          ><input
            type="checkbox"
            v-model="prefs.identify"
            :disabled="prefs.trust === 'ignored'"
          />{{ label('identify') }}</label
        >
        <label
          ><input type="checkbox" v-model="prefs.auto" :disabled="prefs.trust === 'ignored'" />{{
            label('autoLoad')
          }}</label
        >
        <div class="actions">
          <button class="primary" @click="apply">{{ label('save') }}</button
          ><button @click="selected = ''">{{ label('cancel') }}</button>
        </div>
      </div>
      <p class="error" v-if="error" role="alert">{{ error }}</p>
      <template v-if="current">
        <small
          >{{ urlOf(current) }} ·
          {{ label(library.sites[current.node]?.identify ? 'identified' : 'anonymous') }}</small
        >
        <small v-if="offline">{{ label('cached') }}</small>
        <p v-if="loading">{{ label('loading') }}{{ percentText }}</p>
        <div v-else-if="binary" class="row">
          {{ label('binary')
          }}<button :disabled="!!downloading" @click="ask(current)">{{ label('download') }}</button>
        </div>
        <p v-else-if="!lines.length && !error">{{ label('pageEmpty') }}</p>
        <MicronPage
          v-else-if="!error"
          :ref="bindViewer"
          :source="source"
          :lines="lines"
          :form="form"
          :images="images"
          :partials="partials"
          :failed="failed"
          @open="follow"
          @field="(name, value) => (form[name] = value)"
          @check="(part, on) => setMicronChecked(form, part, on)"
          @embed="(line) => fetchEmbed(line, true)"
        />
      </template>
      <template v-else>
        <p class="muted">{{ label('lead') }}</p>
        <div class="row">
          <input class="control grow" v-model="query" :placeholder="label('search')" />
          <label><input type="checkbox" v-model="showIgnored" />{{ label('ignored') }}</label>
        </div>
        <p class="muted" v-if="!shown.length">{{ label('empty') }}</p>
        <ul v-else class="list">
          <li v-for="n in shown" :key="n.dest" class="row">
            <div class="grow">
              <strong>{{ n.name }}</strong> {{ n.trust === 'trusted' ? label('trusted') : '' }}
              <small>{{ n.dest }}</small>
            </div>
            <button @click="edit(n.dest)">{{ label('settings') }}</button>
            <button
              class="primary"
              :disabled="n.trust === 'ignored'"
              @click="open({ node: n.dest, path: DEFAULT_PAGE })"
            >
              {{ label('open') }}
            </button>
          </li>
        </ul>
      </template>
    </div>
    <template v-if="tab === 'bookmarks' || tab === 'recent'">
      <div v-if="tab === 'recent'" class="actions">
        <button
          @click="
            () => {
              clear()
              close()
            }
          "
        >
          {{ label('clear') }}
        </button>
      </div>
      <small v-if="!library[tab].length">{{ label('none') }}</small>
      <ul class="list">
        <li v-for="v in library[tab]" :key="urlOf(v)" class="row">
          <div class="grow">
            {{ library.sites[v.node]?.name || rns.nomadNodes.find((n) => n.dest === v.node)?.name }}
            <small>{{ urlOf(v) }}</small>
          </div>
          <button v-if="tab === 'bookmarks'" @click="bookmark(v)">{{ label('remove') }}</button>
          <button
            class="primary"
            @click="
              () => {
                tab = 'sites'
                open(v, true)
              }
            "
          >
            {{ label('open') }}
          </button>
        </li>
      </ul>
    </template>
    <NomadRooms v-if="tab === 'rooms'" :link="roomLink" />
    <NomadSite :key="rns.identityHash ?? undefined" v-if="siteVisited" v-show="tab === 'site'" />
  </SC_Nomad>
</template>

<script setup lang="ts">
import UiSelect from '@/ui/select'
import { ref, watch } from 'vue'
import MicronPage from './micron-page.vue'
import NomadRooms from './nomad-rooms.vue'
import NomadSite from './nomad-site.vue'
import { SC_Nomad } from './styled'
import { useRnsNomad } from '@/features/mesh/use-rns-nomad'
const {
  t,
  label,
  copy,
  rns,
  errorText,
  library,
  unsaved,
  clear,
  bookmark,
  urlOf,
  query,
  shown,
  selected,
  edit,
  prefs,
  apply,
  showIgnored,
  tab,
  roomLink,
  DEFAULT_PAGE,
  open,
  back,
  move,
  reload,
  close,
  current,
  history,
  future,
  addressInput,
  typed,
  openByAddress,
  viewer,
  source,
  lines,
  form,
  setMicronChecked,
  images,
  partials,
  failed,
  fetchEmbed,
  loading,
  offline,
  binary,
  error,
  follow,
  ask,
  free,
  prompt,
  cancel,
  download,
  downloading,
  retry,
  percentText,
} = useRnsNomad()
function bindViewer(el: unknown) {
  viewer.value = el as typeof viewer.value
}
const tabs = ['sites', 'bookmarks', 'recent', 'rooms', 'site'] as const
const siteVisited = ref(false)
watch(tab, (v) => {
  if (v === 'site') siteVisited.value = true
})
</script>
