<script setup lang="ts">
import UiSelect from '@/ui/select'
import { useMtSets } from '@/features/mesh/use-mt-sets'
import { SC_Tools } from './tools.styled'
const {
  t,
  link,
  scanner,
  mode,
  preview,
  error,
  qr,
  busy,
  radio,
  cancel,
  inspect,
  scan,
  apply,
  showQr,
  copySet,
} = useMtSets()
</script>
<template>
  <SC_Tools>
    <strong>{{ t('mesh.mt.tools.set') }}</strong>
    <div class="row">
      <button v-if="!qr" type="button" @click="showQr">{{ t('mesh.mt.tools.show') }}</button>
      <button v-else @click="cancel">{{ t('mesh.mt.device.dismiss') }}</button>
    </div>
    <template v-if="qr">
      <small class="warn">{{ t('mesh.mt.tools.keys') }}</small>
      <img :src="qr" alt="Meshtastic QR" />
      <button type="button" @click="copySet">{{ t('mesh.mt.channels.share') }}</button>
    </template>
    <template v-else>
      <form @submit.prevent="inspect">
        <label
          >{{ t('mesh.mt.channels.addLink') }}
          <input
            v-model="link"
            placeholder="https://meshtastic.org/e/#..."
            :disabled="busy"
            autocomplete="off"
            spellcheck="false"
            type="password"
          />
        </label>
        <div class="row">
          <UiSelect
            v-model:value="mode"
            :disabled="busy"
            :aria-label="t('mesh.mt.tools.set')"
            :options="[
              { value: 'add', label: t('mesh.channels.add') },
              { value: 'replace', label: t('mesh.mt.tools.replace') },
            ]"
          />
          <button type="button" @click="scanner = !scanner" :disabled="busy">QR</button>
          <button :disabled="busy || !link.trim()" type="submit">
            {{ t('mesh.mt.tools.preview') }}
          </button>
        </div>
      </form>
      <slot v-if="scanner" :scan="scan" />
      <span v-if="error" role="alert">{{ error }}</span>
      <div class="stack" v-if="preview">
        <small>{{ radio }} {{ t('mesh.mt.tools.preserve') }}</small>
        <ul>
          <li v-for="c in preview.plan.rows" :key="c.index">
            #{{ c.index }} {{ c.name }} - {{ t('mesh.mt.channels.kind.' + c.kind) }}
            {{ c.same ? '(=)' : '' }}
          </li>
        </ul>
        <strong v-if="preview.plan.removed.length" class="warn"
          >{{ t('mesh.channels.remove') }} - {{ preview.plan.removed.join(', ') }}</strong
        >
        <small v-if="!preview.plan.changes.length">{{ t('mesh.mt.channels.linkNothing') }}</small>
        <div class="row">
          <button
            v-if="preview.plan.changes.length"
            type="button"
            class="primary"
            :disabled="busy"
            @click="apply"
          >
            {{ t('mesh.mt.tools.confirm') }}
          </button>
          <button type="button" @click="cancel" :disabled="busy">
            {{ t('messenger.cancel') }}
          </button>
        </div>
      </div>
    </template>
  </SC_Tools>
</template>
