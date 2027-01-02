<script setup lang="ts">
import UiSelect from '@/ui/select'
import { useMtSettings } from '@/features/mesh/use-mt-settings'
import { SC_Tools } from './tools.styled'
const { mt, t, modern, fields, section, roles, busy, channel, form, save } = useMtSettings()
const precisionOptions = [0, ...Array.from({ length: 23 }, (_, i) => i + 10)].map((value) => ({
  value,
  label: String(value),
}))
</script>
<template>
  <SC_Tools v-if="fields.length">
    <details>
      <summary>{{ t('mesh.mt.tools.settings') }}</summary>
      <form autocomplete="off" @submit.prevent="save">
        <UiSelect
          v-model:value="section"
          :aria-label="t('mesh.mt.tools.settings')"
          :disabled="busy"
          :options="fields.map((value) => ({ value, label: t('mesh.mt.tools.' + value) }))"
        />
        <label v-if="section === 'hops'"
          >{{ t('mesh.mt.tools.hops') }} (1-7)<input
            required
            v-model.number="form.hops"
            type="number"
            min="1"
            max="7"
        /></label>
        <label v-if="section === 'role'"
          >{{ t('mesh.mt.tools.role')
          }}<UiSelect
            v-model:value="form.role"
            :options="roles.map((label, value) => ({ value, label }))"
        /></label>
        <label class="row" v-if="section === 'saving'"
          ><input v-model="form.saving" type="checkbox" />{{ t('mesh.mt.tools.saving') }}</label
        >
        <label v-if="section === 'pin'"
          >Bluetooth PIN (100000-999999)<input
            type="password"
            required
            v-model="form.pin"
            inputmode="numeric"
            pattern="[1-9][0-9]{5}"
            maxlength="6"
            autocomplete="new-password"
        /></label>
        <template v-if="section === 'wifi'">
          <label class="row"><input v-model="form.wifi" type="checkbox" />Wi-Fi</label>
          <div v-if="form.wifi" class="grid">
            <label>SSID<input v-model="form.ssid" required maxlength="32" /></label>
            <label
              >WPA PSK (8-63)<input
                type="password"
                required
                v-model="form.password"
                autocomplete="new-password"
                maxlength="63"
            /></label>
          </div>
          <small class="warn">{{ t('mesh.mt.tools.tcp') }}</small>
        </template>
        <template v-if="section === 'precision'">
          <label
            >{{ t('mesh.channels.title')
            }}<UiSelect
              v-model:value="channel"
              :options="mt.channels.map((c) => ({ value: c.index, label: c.name }))"
          /></label>
          <label
            >{{ t('mesh.mt.tools.precision')
            }}<UiSelect v-model:value="form.precision" :options="precisionOptions"
          /></label>
          <small class="warn">{{ t('mesh.mt.tools.location') }}</small>
        </template>
        <div v-if="section === 'telemetry'" class="grid">
          <label v-if="modern" class="row"
            ><input type="checkbox" v-model="form.enabled" />{{
              t('mesh.mt.tools.telemetry')
            }}</label
          >
          <label
            >{{ t('mesh.mt.tools.interval')
            }}<input type="number" min="0" v-model.number="form.seconds" required
          /></label>
          <label class="row"
            ><input type="checkbox" v-model="form.environment" />{{
              t('mesh.mt.tools.environment')
            }}</label
          >
          <label
            >{{ t('mesh.mt.tools.interval')
            }}<input type="number" min="0" v-model.number="form.environmentSeconds" required
          /></label>
        </div>
        <small v-if="section === 'pin' && mt.target?.transport === 'tcp'" class="warn">{{
          t('mesh.mt.tools.tcp')
        }}</small>
        <small>{{ t('mesh.mt.tools.reboot') }}</small>
        <div class="row">
          <button class="primary" type="submit" :disabled="busy">
            {{ t('mesh.mt.tools.save') }}
          </button>
        </div>
      </form>
    </details></SC_Tools
  >
</template>
