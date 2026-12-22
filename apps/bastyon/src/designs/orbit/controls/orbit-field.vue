<script setup lang="ts">
import { useId } from 'vue'
import { SC_Field } from './styled'

defineOptions({ inheritAttrs: false })
defineProps<{ label: string; hint?: string; error?: string; hideLabel?: boolean }>()
const value = defineModel<string>({ required: true })
const id = useId()
</script>

<template>
  <SC_Field>
    <label :for="id" :data-hidden="hideLabel || undefined">{{ label }}</label>
    <div>
      <slot name="prefix" />
      <input
        v-model="value"
        v-bind="$attrs"
        :id="id"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error || hint ? id + '-message' : undefined"
      />
      <slot name="suffix" />
    </div>
    <small v-if="error || hint" :id="id + '-message'" :role="error ? 'alert' : undefined">
      {{ error || hint }}
    </small>
  </SC_Field>
</template>
