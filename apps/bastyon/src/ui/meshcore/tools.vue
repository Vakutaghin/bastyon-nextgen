<script setup lang="ts">
import UiSelect from '@/ui/select'
import { useMcTools } from '@/features/mesh/use-mc-tools'
import { SC_Tools, SC_Neighbors } from '../meshtastic/tools.styled'
const {
  t,
  mc,
  copy,
  selected,
  target,
  card,
  link,
  raw,
  scanner,
  qr,
  busy,
  notice,
  confirmShare,
  password,
  access,
  readings,
  preview,
  state,
  path,
  available,
  canLogin,
  fingerprint,
  label,
  inspect,
  toggle,
  run,
  reset,
  ADV_TYPE,
} = useMcTools()
</script>
<template>
  <SC_Tools data-testid="mc-tools">
    <details @toggle="toggle">
      <summary>{{ t('mesh.mc.tools') }}</summary>
      <div class="stack">
        <form @submit.prevent="inspect(raw)">
          <label
            >{{ t('mesh.mc.link')
            }}<input
              v-model="raw"
              :disabled="busy"
              placeholder="meshcore://contact/add?..."
              maxlength="640"
              autocomplete="off"
              spellcheck="false"
          /></label>
          <div class="row">
            <button type="button" :disabled="busy" @click="scanner = !scanner">QR</button>
            <button :disabled="busy || !raw.trim()">{{ t('mesh.mt.tools.preview') }}</button>
          </div>
          <slot v-if="scanner" :scan="inspect" />
        </form>
        <div v-if="preview" class="stack tile">
          <b
            >{{ preview.name }} /
            {{
              t('mesh.contacts.kind.' + ['', 'chat', 'repeater', 'room', 'sensor'][preview.type])
            }}</b
          >
          <small>{{ t('mesh.mc.verify') }}</small>
          <code>{{ fingerprint(preview.publicKey) }}</code>
          <span v-if="state && state !== 'new'" role="alert">{{ t('mesh.mc.' + state) }}</span>
          <div class="row">
            <button v-if="state === 'new'" class="primary" :disabled="busy" @click="run('import')">
              {{ t('mesh.contacts.add') }}
            </button>
            <button :disabled="busy" @click="raw = ''">{{ t('messenger.cancel') }}</button>
          </div>
        </div>
        <label
          >{{ t('mesh.contacts.title') }}
          <UiSelect
            v-model:value="selected"
            :disabled="busy"
            :options="[
              { value: '', label: t('mesh.device.name') + ' / ' + (mc.self?.name ?? '') },
              ...mc.contacts.map((c) => ({
                value: c.publicKey,
                label: c.name + ' / ' + c.publicKey.slice(0, 12),
              })),
            ]"
          />
        </label>
        <small v-if="card">{{ fingerprint(card.publicKey) }}</small>
        <div class="row" v-if="link">
          <button @click="copy(link, t('mesh.mc.copied'))">
            {{ t('mesh.mc.link') }} - {{ t('mesh.device.copyKey') }}
          </button>
          <button :disabled="busy" @click="qr ? (qr = '') : run('qr')">
            {{ qr ? t('mesh.mt.device.dismiss') : 'QR' }}
          </button>
          <button v-if="target" :disabled="busy || confirmShare" @click="confirmShare = true">
            {{ t('mesh.mc.share') }}
          </button>
        </div>
        <img v-if="qr" :src="qr" alt="MeshCore QR" />
        <template v-if="confirmShare">
          <small class="warn">{{ t('mesh.mc.broadcast') }}</small>
          <div class="row">
            <button :disabled="busy" @click="run('share')">{{ t('mesh.mc.share') }}</button>
            <button @click="confirmShare = false">{{ t('messenger.cancel') }}</button>
          </div>
        </template>
        <template v-if="target">
          <strong>{{ t('mesh.mc.path') }}</strong>
          <small v-if="!path">{{ t('mesh.contacts.flood') }}</small>
          <template v-else>
            <small v-if="path.stale" class="warn">{{ t('mesh.mc.stale') }}</small>
            <small v-if="!path.hops.length">{{ t('mesh.contacts.direct') }}</small>
            <SC_Neighbors class="scroll">
              <svg
                :viewBox="'0 0 320 ' + 44 * (path.hops.length + 2)"
                role="img"
                :aria-label="t('mesh.mc.path')"
              >
                <g
                  v-for="i in path.hops.length + 2"
                  :key="i"
                  :transform="'translate(15,' + (44 * i - 22) + ')'"
                >
                  <line
                    v-if="i > 1"
                    y1="-35"
                    y2="-9"
                    :stroke-dasharray="path.stale ? '3 4' : undefined"
                  />
                  <path v-if="i > 1" d="M-4 -15 L4 -15 L0 -8 Z" />
                  <circle r="6" :class="{ center: i === 1 || i === path.hops.length + 2 }" />
                  <text x="158" y="4">
                    {{
                      i === 1
                        ? mc.self?.name
                        : i === path.hops.length + 2
                          ? target.name
                          : path.hops[i - 2]?.peer?.name || path.hops[i - 2]?.prefix + ' ?'
                    }}
                  </text>
                </g>
              </svg>
            </SC_Neighbors>
            <div v-for="(hop, i) in path.hops" :key="i" class="path">
              {{ i + 1 }} / {{ hop.prefix }}
              <button v-if="hop.peer" :disabled="busy" @click="selected = hop.peer.publicKey">
                {{ hop.peer.name || hop.peer.publicKey.slice(0, 12) }}
              </button>
              <small v-else>{{
                t(hop.ambiguous ? 'mesh.mc.ambiguous' : 'mesh.mt.tools.empty')
              }}</small>
            </div>
          </template>
        </template>
        <template v-if="target?.type === ADV_TYPE.REPEATER">
          <strong>{{ t('mesh.contacts.kind.repeater') }} / {{ target.name }}</strong>
          <small v-if="!canLogin">{{ t('mesh.mc.unsupported') }}</small>
          <form v-else-if="!access" @submit.prevent="run('login')">
            <small>{{ t('mesh.mc.session') }}</small>
            <label
              >{{ t('mesh.contacts.password')
              }}<input
                type="password"
                v-model="password"
                :disabled="busy"
                maxlength="15"
                autocomplete="off"
            /></label>
            <button :disabled="busy">{{ t('mesh.contacts.login') }}</button>
          </form>
          <template v-else>
            <div class="row">
              <b>{{ t(access.admin ? 'mesh.mc.admin' : 'mesh.mc.guest') }}</b>
              <small>{{ t('mesh.mc.protocol') }} {{ access.level || '?' }}</small>
              <button :disabled="busy" @click="reset">{{ t('mesh.mc.close') }}</button>
            </div>
            <div class="row">
              <button
                v-for="action in available"
                :key="action"
                :disabled="busy"
                @click="run(action)"
              >
                {{ label(action) }}
              </button>
            </div>
            <div class="grid">
              <div class="tile" v-for="(reading, i) in readings" :key="i">
                <small>{{ label(reading.label) }} {{ reading.channel }}</small>
                <b>{{ reading.value }} {{ reading.unit }}</b>
              </div>
            </div>
          </template>
        </template>
        <span v-if="busy || notice" role="status">{{
          busy ? t('mesh.mt.tools.waiting') : notice
        }}</span>
      </div>
    </details>
  </SC_Tools>
</template>
