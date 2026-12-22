<script setup lang="ts">
import { SC_Button } from './styled'

withDefaults(
  defineProps<{
    variant?: 'primary' | 'soft' | 'ghost' | 'danger'
    type?: 'submit' | 'reset' | 'button'
    disabled?: boolean
    busy?: boolean
    iconLabel?: string
  }>(),
  { variant: 'primary', type: 'button' }
)
</script>

<template>
  <SC_Button
    :type="type"
    :data-variant="variant"
    :aria-label="iconLabel"
    :data-icon="iconLabel ? '' : undefined"
    :disabled="disabled || busy"
    :aria-busy="busy || undefined"
  >
    <i v-if="busy" aria-hidden="true" />
    <slot />
  </SC_Button>
</template>
