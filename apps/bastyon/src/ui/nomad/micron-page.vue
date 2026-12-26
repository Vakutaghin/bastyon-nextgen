<template>
  <SC_MicronPage ref="container" :fg="header('fg')" :bg="header('bg')">
    <template v-for="{ line, index } in visible" :key="index">
      <SC_MicronLine
        v-if="line.kind === 'text'"
        :data-index="index"
        :align="line.align"
        :depth="line.depth"
        :heading="line.heading"
        :literal="line.literal"
      >
        <button
          v-if="line.fold !== undefined"
          class="fold"
          :aria-expanded="expanded(line, index)"
          :aria-label="label('fold')"
          @click="folds[index] = !expanded(line, index)"
        >
          {{ expanded(line, index) ? '[-]' : '[+]' }}
        </button>
        <MicronParts :parts="line.parts" :form="form" v-on="handlers" />
      </SC_MicronLine>
      <SC_MicronDivider
        v-else-if="line.kind === 'divider'"
        :depth="line.depth"
        aria-hidden="true"
        >{{ line.char.repeat(200) }}</SC_MicronDivider
      >
      <table v-else-if="line.kind === 'table'">
        <tbody>
          <tr v-for="(row, i) in line.rows" :key="i">
            <td v-for="(cell, j) in row" :key="j" :data-align="line.align[j]">
              <MicronParts :parts="cell" :form="form" v-on="handlers" />
            </td>
          </tr>
        </tbody>
      </table>
      <template v-else-if="line.kind === 'image' || line.kind === 'partial'">
        <img
          v-if="line.kind === 'image' && images?.[line.url]"
          :src="images[line.url]"
          :alt="line.alt"
        />
        <SC_MicronLink
          v-else
          :bold="false"
          :italic="false"
          :underline="true"
          type="button"
          :disabled="preview"
          @click="emit('embed', line)"
        >
          {{ failed?.includes(line.url) ? label('retry') : label('load') }}
          {{ line.kind === 'image' ? line.alt : line.url }}
        </SC_MicronLink>
      </template>
      <SC_MicronLine v-else :depth="0" :heading="0" :literal="false" />
    </template>
  </SC_MicronPage>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { color, type MicronLine, type MicronForm, type MicronPart } from '@/mesh/reticulum/micron'
import { SC_MicronPage, SC_MicronLine, SC_MicronDivider, SC_MicronLink } from './micron-page.styled'
import MicronParts from './micron-parts.vue'
type Link = Extract<MicronPart, { kind: 'link' }>
type Check = Extract<MicronPart, { kind: 'check' }>
const props = defineProps<{
  lines: MicronLine[]
  form: MicronForm
  source?: string
  images?: Record<string, string>
  partials?: Record<string, MicronLine[]>
  failed?: string[]
  preview?: boolean
}>()
const emit = defineEmits<{
  open: [part: Link]
  field: [name: string, value: string]
  check: [part: Check, on: boolean]
  embed: [part: Extract<MicronLine, { kind: 'partial' | 'image' }>]
}>()
const { t } = useI18n()
const label = (k: string) => t('mesh.rns.nomad.' + k)
const handlers = {
  open: (p: Link) => emit('open', p),
  field: (n: string, v: string) => emit('field', n, v),
  check: (p: Check, on: boolean) => emit('check', p, on),
}
function header(key: string) {
  const raw = props.source
    ?.slice(0, 128)
    .split('\n')
    .find((s) => s.startsWith('#!' + key + '='))
    ?.slice(5)
    .trim()
  return raw ? (color(raw) ?? undefined) : undefined
}
const container = ref<{ $el: HTMLElement }>()
const folds = ref<Record<number, boolean>>({})
watch(
  () => props.lines,
  () => {
    folds.value = {}
  }
)
const expanded = (line: { fold?: boolean }, index: number) =>
  folds.value[index] ?? line.fold !== false
const all = computed(() => {
  const out: MicronLine[] = []
  function append(lines: MicronLine[], depth = 0) {
    for (const line of lines) {
      if (out.length >= 5000) return
      out.push(line)
      if (line.kind === 'partial' && depth < 2) append(props.partials?.[line.url] ?? [], depth + 1)
    }
  }
  append(props.lines)
  return out.map((line, index) => ({ line, index }))
})
const visible = computed(() => {
  let hidden = 0
  return all.value.filter(({ line, index }) => {
    if (
      hidden &&
      ((line.depth ?? hidden) < hidden ||
        (line.kind === 'text' && line.heading && line.depth <= hidden))
    )
      hidden = 0
    if (hidden) return false
    if (line.kind === 'text' && !expanded(line, index)) hidden = line.depth
    return true
  })
})
function restore(pos: number, anchor: string) {
  const el = container.value?.$el
  if (!el) return
  if (!anchor) {
    el.scrollTop = pos
    return
  }
  const target = all.value.find(
    ({ line }) => line.kind === 'text' && line.anchors?.includes(anchor)
  )
  if (!target) return
  for (const { index, line } of all.value.slice(0, target.index))
    if (line.kind === 'text' && line.fold !== undefined) folds.value[index] = true
  void nextTick(() =>
    el.querySelector('[data-index="' + target.index + '"]')?.scrollIntoView({ block: 'nearest' })
  )
}
defineExpose({ restore, position: () => container.value?.$el?.scrollTop ?? 0 })
</script>
