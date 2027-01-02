<template>
  <SC_Map class="stack">
    <div class="row">
      <label v-for="(net, i) in networks" :key="net">
        <input v-model="filters" type="checkbox" :value="net" />
        <span aria-hidden="true">{{ ['●', '■', '▲'][i] }}</span
        >{{ label(net) }}
      </label>
    </div>
    <canvas ref="canvas" role="img" :aria-label="t('mesh.map.title')" />
    <div class="row">
      <button type="button" @click="scale(2)">+</button>
      <button type="button" @click="scale(0.5)">-</button>
      <button type="button" @click="overview">{{ t('mesh.map.overview') }}</button>
      <small>Natural Earth {{ region?.attribution }}</small>
    </div>
    <div v-if="selected" class="stack tile selection">
      <strong>{{ label(selected.network) }} / {{ selected.name }}</strong>
      <code>{{ selected.latitude }}, {{ selected.longitude }}</code>
      <span>{{ age(selected) }} / {{ t('mesh.map.accuracy') }} {{ accuracy(selected) }}</span>
      <small v-if="selected.via">{{ t('mesh.map.via', { address: selected.via }) }}</small>
      <button v-if="peer" type="button" @click="write(peer)">
        {{ t('mesh.contacts.write') }} - {{ peer.name }}
      </button>
    </div>
    <small v-if="!points.length">{{ t('mesh.map.empty') }}</small>
    <div v-else class="scroll stack">
      <button
        v-for="p in points"
        :key="p.id"
        type="button"
        :aria-pressed="selected?.id === p.id"
        @click="focus(p)"
      >
        {{ label(p.network) }} / {{ p.name }}
        <small
          >{{ age(p) }} / {{ accuracy(p) }}
          {{ p.via ? t('mesh.map.via', { address: p.via }) : '' }}</small
        >
      </button>
    </div>
    <details data-testid="map-offline">
      <summary>{{ t('mesh.map.offline') }}</summary>
      <div class="stack">
        <template v-if="region">
          <small
            >{{ region.attribution }} / {{ region.size }} B / z{{ region.header.minZoom }}-{{
              region.header.maxZoom
            }}</small
          >
          <code>{{ region.digest }}</code>
        </template>
        <small>{{ t('mesh.map.replace') }}</small>
        <div class="row">
          <button type="button" :disabled="busy" @click="testRegion">
            {{ t('mesh.map.demo') }}
          </button>
          <button v-if="stored" type="button" :disabled="busy" @click="remove">
            {{ t('mesh.module.remove') }}
          </button>
        </div>
        <label
          >PMTiles v3 / PNG (256, 512) / 64 MiB
          <input type="file" accept=".pmtiles" :disabled="busy" @change="choose" />
        </label>
        <label>SHA-256<input v-model.trim="digest" :disabled="busy" autocomplete="off" /></label>
        <button
          type="button"
          :disabled="busy || !file || !/^[0-9a-f]{64}$/i.test(digest)"
          @click="importFile"
        >
          {{ t('mesh.map.install') }}
        </button>
        <button v-if="busy" type="button" @click="cancel">{{ t('mesh.module.cancel') }}</button>
        <span v-if="failed" role="alert">{{ t('mesh.map.invalid') }}</span>
      </div>
    </details>
    <details data-testid="map-share">
      <summary>{{ t('mesh.map.share') }}</summary>
      <div class="stack">
        <small>{{ t('mesh.map.privacy') }}</small>
        <label
          >{{ t('mesh.map.target') }}
          <UiSelect
            v-model:value="dest"
            :disabled="sending"
            :options="[
              { value: '', label: '-' },
              ...targets.map((p) => ({
                value: p.id,
                label: label(p.network) + ' / ' + p.name + ' / ' + p.address.slice(0, 12),
              })),
            ]"
          />
        </label>
        <code v-if="recipient">{{ recipient.address }}</code>
        <div class="grid">
          <label
            >{{ t('mesh.mc.lat')
            }}<input v-model="lat" :disabled="sending" autocomplete="off" maxlength="16"
          /></label>
          <label
            >{{ t('mesh.mc.lon')
            }}<input v-model="lon" :disabled="sending" autocomplete="off" maxlength="16"
          /></label>
          <label
            >{{ t('mesh.map.accuracy') }}
            <UiSelect
              v-model:value="digits"
              :disabled="sending"
              :options="[
                { value: 0, label: '-' },
                ...[2, 3, 5].map((d) => ({ value: d, label: (10 ** -d).toFixed(d) + '°' })),
              ]"
            />
          </label>
        </div>
        <code v-if="preview">{{ preview }}</code>
        <button
          class="primary"
          type="button"
          :disabled="!preview || !recipient || sending"
          @click="send"
        >
          {{ t('mesh.map.send') }}
        </button>
      </div>
    </details>
    <span v-if="notice" role="status">{{ t('mesh.map.' + notice) }}</span>
  </SC_Map>
</template>
<script setup lang="ts">
import UiSelect from '@/ui/select'
import { SC_Map } from './view.styled'
import { useMeshMap } from '@/features/mesh/use-mesh-map'
const props = defineProps<{ owner: string }>()
const {
  t,
  networks,
  filters,
  points,
  targets,
  focus,
  label,
  selected,
  peer,
  write,
  age,
  accuracy,
  overview,
  scale,
  region,
  failed,
  busy,
  stored,
  digest,
  file,
  cancel,
  testRegion,
  choose,
  importFile,
  remove,
  send,
  preview,
  recipient,
  lat,
  lon,
  digits,
  dest,
  sending,
  notice,
} = useMeshMap(props.owner)
</script>
