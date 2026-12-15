<script setup lang="ts">
import { nextTick, useId } from 'vue'
import { SC_Switch } from './styled'

defineProps<{ label: string; description?: string; disabled?: boolean }>()
const checked = defineModel<boolean>({ required: true })
const id = useId()

async function change(event: Event) {
  const input = event.target as HTMLInputElement
  checked.value = input.checked
  // Для действия с подтверждением (например, Tor) ждем решения владельца.
  await nextTick()
  input.checked = checked.value
}
</script>

<template>
  <SC_Switch>
    <input
      :checked="checked"
      @change="change"
      type="checkbox"
      role="switch"
      :disabled="disabled"
      :aria-labelledby="id"
      :aria-describedby="description ? id + '-info' : undefined"
    />
    <slot name="icon" />
    <span>
      <span :id="id">{{ label }}</span>
      <small v-if="description" :id="id + '-info'">{{ description }}</small>
    </span>
  </SC_Switch>
</template>
