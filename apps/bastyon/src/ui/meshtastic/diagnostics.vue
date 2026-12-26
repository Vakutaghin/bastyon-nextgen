<script setup lang="ts">
import { useMtDiagnostics } from '@/features/mesh/use-mt-diagnostics'
import { SC_Tools, SC_Neighbors } from './tools.styled'
const {
  t,
  target,
  peers,
  data,
  metrics,
  edges,
  graph,
  channel,
  channels,
  minutes,
  age,
  name,
  points,
  request,
  path,
  sides,
} = useMtDiagnostics()
</script>
<template>
  <SC_Tools v-if="data">
    <details>
      <summary>{{ t('mesh.mt.tools.diagnostics') }}</summary>
      <div class="stack">
        <label v-if="peers.length"
          >{{ t('mesh.mt.nodes.title')
          }}<select v-model.number="target">
            <option v-for="p in peers" :key="p.num" :value="p.num">{{ p.label }}</option>
          </select></label
        >
        <strong>{{ t('mesh.mt.tools.telemetry') }}</strong>
        <small v-if="!metrics.length">{{ t('mesh.mt.tools.empty') }}</small>
        <template v-for="group in metrics" :key="group.num">
          <span>{{ name(group.num) }}</span>
          <div class="grid">
            <div v-for="m in group.fields" :key="m.key" class="tile">
              <small>{{ t('mesh.mt.tools.' + m.key) }}</small>
              <b>{{ m.value }}</b>
              <small :class="{ warn: m.old }">{{ m.age }}</small>
            </div>
          </div>
        </template>
        <template v-if="target">
          <strong>{{ t('mesh.mt.tools.neighbors') }}</strong>
          <small v-if="!edges.length">{{ t('mesh.mt.tools.empty') }}</small>
          <SC_Neighbors v-if="graph.length"
            ><svg viewBox="-150 -126 300 266" role="img" :aria-label="t('mesh.mt.tools.neighbors')">
              <defs>
                <marker
                  id="mt-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M0 0 L10 5 L0 10 Z" />
                </marker>
              </defs>
              <g v-for="n in graph" :key="n.id">
                <title>{{ name(n.id) }}</title>
                <line
                  :x1="n.x1"
                  :x2="n.x2"
                  :y1="n.y1"
                  :y2="n.y2"
                  :marker-start="n.incoming ? 'url(#mt-arrow)' : undefined"
                  :marker-end="n.outgoing ? 'url(#mt-arrow)' : undefined"
                />
                <circle :cx="n.x" :cy="n.y" r="6" />
                <text :x="n.x" :y="n.y + 19">{{ name(n.id).slice(-6) }}</text>
              </g>
              <circle class="center" r="11" />
              <text y="34">{{ name(target).slice(-6) }}</text>
            </svg></SC_Neighbors
          >
          <div v-for="e in edges" :key="e.from + '-' + e.to" class="path">
            {{ name(e.from) }} &rarr; {{ name(e.to) }}
            <small>SNR {{ e.snr ?? '?' }} dB / {{ age(e.time) }}</small>
          </div>
          <div class="row">
            <button :disabled="data.trace?.state === 'waiting'" @click="request('trace')">
              {{ t('mesh.mt.tools.trace') }}
            </button>
            <span v-if="data.trace?.to === target" role="status">{{
              t('mesh.mt.tools.' + data.trace.state)
            }}</span>
          </div>
          <template v-if="path">
            <div v-for="side in sides" :key="side" class="stack">
              <b>{{ t('mesh.mt.tools.' + side) }}</b>
              <div class="path">
                <template v-for="(e, i) in path[side].edges" :key="i">
                  <span v-if="!i">{{ name(e.from) }}</span>
                  <small>&rarr; {{ e.snr ?? '?' }} dB &rarr;</small>{{ name(e.to) }}
                </template>
                <span class="warn" v-if="path[side].loop">{{ t('mesh.mt.tools.loop') }}</span>
                <small v-if="path[side].partial">{{ t('mesh.mt.tools.partial') }}</small>
              </div>
            </div>
          </template>
          <strong>Store &amp; Forward</strong>
          <small>{{ t('mesh.mt.tools.historyHint') }}</small>
          <form v-if="channels.length" @submit.prevent="request('history')">
            <div class="grid">
              <label
                >{{ t('mesh.channels.title')
                }}<select v-model.number="channel">
                  <option v-for="c in channels" :key="c.id" :value="c.index">{{ c.name }}</option>
                </select></label
              >
              <label
                >{{ t('mesh.mt.tools.minutes')
                }}<input v-model.number="minutes" type="number" required min="1" max="1440"
              /></label>
            </div>
            <div class="row">
              <button type="submit" :disabled="data.history?.state === 'waiting'">
                {{ t('mesh.mt.tools.history') }}
              </button>
              <span v-if="data.history" role="status"
                >{{ name(data.history.to) }} / {{ t('mesh.mt.tools.' + data.history.state) }}
                {{ data.history.count }}/{{ data.history.expected ?? '?' }}</span
              >
            </div>
          </form>
        </template>
        <strong>{{ t('mesh.mt.tools.points') }} ({{ points?.length }})</strong>
        <div class="stack scroll">
          <div v-for="p in points" :key="p.channel + '-' + p.id" class="tile">
            {{ p.name || p.id }} / {{ p.latitude }}, {{ p.longitude
            }}<small>{{ p.description }} / {{ name(p.from) }} / {{ age(p.time) }}</small>
          </div>
        </div>
        <strong>{{ t('mesh.mt.tools.range') }} ({{ data.range.length }})</strong>
        <div class="stack scroll">
          <div v-for="r in data.range" :key="r.from + '-' + r.id" class="tile">
            {{ name(r.from) }} / #{{ r.seq }} / {{ r.meters ?? '?' }} m
            <small
              >SNR {{ r.snr }} dB / RSSI {{ r.rssi ?? '?' }} dBm / {{ t('mesh.mt.tools.hops') }}
              {{ r.hops ?? '?' }} / {{ age(r.time) }}</small
            >
          </div>
        </div>
        <small
          >{{ t('mesh.mt.tools.traffic') }} / TX {{ data.txBytes }} B / RX
          {{ data.rxBytes }} B</small
        >
      </div>
    </details>
  </SC_Tools>
</template>
