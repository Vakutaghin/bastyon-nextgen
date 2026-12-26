<template>
  <div class="stack">
    <p class="muted">{{ label('siteInfo') }}</p>
    <div v-if="state" class="row">
      <strong>{{ state.active ? label('online') : label('offline') }}</strong>
      <code class="grow">{{ state.address }}</code>
      <button @click="copy(state.address, label('copied'))">{{ label('copy') }}</button>
      <button v-if="state.active" :disabled="busy" @click="run('unpublish')">
        {{ label('stop') }}
      </button>
    </div>
    <input v-model="name" class="control" :placeholder="label('siteName')" maxlength="80" />
    <textarea
      v-model="page"
      class="control"
      rows="7"
      :aria-label="label('source')"
      spellcheck="false"
    ></textarea>
    <div class="row">
      <input
        class="control grow"
        type="file"
        multiple
        :aria-label="label('assets')"
        @change="add"
      />
      <button @click="saveDraft">{{ label('draft') }}</button>
    </div>
    <small>{{ label('assetInfo') }}</small>
    <div v-for="(a, i) in assets" :key="a.path" class="row">
      <code class="grow">{{ a.path }}</code
      ><button @click="assets.splice(i, 1)">{{ label('remove') }}</button>
    </div>
    <details>
      <summary>{{ label('preview') }}</summary>
      <MicronPage :lines="preview" :source="page" :form="form" :images="images" preview />
    </details>
    <label><input type="checkbox" v-model="board" />{{ label('board') }}</label>
    <label><input type="checkbox" v-model="restricted" />{{ label('restricted') }}</label>
    <textarea
      v-if="restricted"
      v-model="allowed"
      class="control"
      :placeholder="label('allowed')"
      rows="3"
    ></textarea>
    <div class="actions">
      <button class="primary" :disabled="!valid || busy" @click="run('publish')">
        {{ state?.active ? label('updateSite') : label('publish') }}
      </button>
      <button v-if="state?.active" :disabled="busy" @click="run('site')">
        {{ label('reload') }}
      </button>
      <button v-if="state?.posts?.length" @click="run('clearBoard')">
        {{ label('clearBoard') }}
      </button>
    </div>
    <p v-for="(post, i) in state?.posts" :key="i">{{ post }}</p>
    <small v-if="notice">{{ notice }}</small>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
  </div>
</template>
<script setup lang="ts">
import MicronPage from './micron-page.vue'
import { useNomadSite } from '@/features/mesh/use-nomad-site'
const {
  label,
  copy,
  name,
  page,
  board,
  restricted,
  allowed,
  assets,
  error,
  notice,
  busy,
  state,
  preview,
  form,
  images,
  valid,
  run,
  add,
  saveDraft,
} = useNomadSite()
void run('site')
</script>
