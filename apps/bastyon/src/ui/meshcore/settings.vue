<script setup lang="ts">
import UiSelect from '@/ui/select'
import { useMcSettings } from '@/features/mesh/use-mc-settings'
import { SC_Tools } from '../meshtastic/tools.styled'
const {
  t,
  mc,
  draft,
  saving,
  notice,
  preset,
  presets,
  changes,
  fields,
  enabled,
  apply,
  reset,
  save,
} = useMcSettings()
</script>
<template>
  <SC_Tools data-testid="mc-settings">
    <details>
      <summary>{{ t('mesh.mt.tools.settings') }} - TX {{ mc.self?.txPower }} dBm</summary>
      <small
        >Companion {{ mc.device?.version }} / {{ t('mesh.mc.protocol') }}
        {{ mc.device?.firmwareVerCode ?? '?' }}</small
      >
      <form v-if="enabled" @submit.prevent="save" @input="notice = ''">
        <small>{{ t('mesh.mc.region') }}</small>
        <label
          >{{ t('mesh.mt.device.preset') }}
          <UiSelect
            v-model:value="preset"
            @change="apply"
            :disabled="saving"
            :options="[
              { value: '', label: '-' },
              ...presets.map(([value, freq]) => ({ value, label: value + ' / ' + freq + ' MHz' })),
            ]"
          />
        </label>
        <div class="grid">
          <label v-for="[k, label, min, max, step] in fields" :key="k"
            >{{ label }}
            <input
              v-model.number="draft[k]"
              type="number"
              required
              :min="min"
              :max="max"
              :step="step"
              :disabled="saving"
              @input="preset = ''"
            />
          </label>
        </div>
        <label class="row"
          ><input v-model="draft.location" type="checkbox" :disabled="saving" />{{
            t('mesh.mc.location')
          }}</label
        >
        <div v-if="draft.location" class="grid">
          <label
            >{{ t('mesh.mc.lat')
            }}<input
              v-model.number="draft.lat"
              type="number"
              required
              min="-90"
              max="90"
              step="0.000001"
              :disabled="saving"
          /></label>
          <label
            >{{ t('mesh.mc.lon')
            }}<input
              v-model.number="draft.lon"
              type="number"
              required
              min="-180"
              max="180"
              step="0.000001"
              :disabled="saving"
          /></label>
        </div>
        <small v-if="!changes" role="alert">{{ t('mesh.errors.invalid_setting') }}</small>
        <div class="row">
          <button class="primary" type="submit" :disabled="saving || !changes?.length">
            {{ t('mesh.mt.tools.save') }}
          </button>
          <button type="button" :disabled="saving" @click="reset">
            {{ t('messenger.cancel') }}
          </button>
        </div>
        <span v-if="notice" role="status">{{ notice }}</span>
      </form>
      <small v-else>{{ t('mesh.mc.unsupported') }}</small>
    </details>
    <small v-if="mc.self?.advertLocPolicy" class="warn">{{ t('mesh.mc.location') }}</small>
  </SC_Tools>
</template>
