<template>
  <SC_PinPad>
    <SC_PinDots
      role="img"
      :aria-label="t('appLock.digitsEntered', { n: value.length, total: length })"
      :class="{ shake }"
      @animationend="shake = false"
    >
      <SC_PinDot v-for="i in length" :key="i" :class="{ filled: i <= value.length, error }" />
    </SC_PinDots>

    <SC_Keypad :class="{ compact }">
      <SC_Key
        v-for="d in TOP_DIGITS"
        :key="d"
        type="button"
        :disabled="disabled"
        @pointerdown="onPointerDown($event, d)"
        @click="onKeyboardClick($event, d)"
      >
        {{ d }}
      </SC_Key>
      <SC_KeyGap />
      <SC_Key
        type="button"
        :disabled="disabled"
        @pointerdown="onPointerDown($event, '0')"
        @click="onKeyboardClick($event, '0')"
      >
        0
      </SC_Key>
      <SC_Key
        type="button"
        class="plain"
        :aria-label="t('appLock.erase')"
        :disabled="disabled || value.length === 0"
        @pointerdown="onPointerDown($event, ERASE)"
        @click="onKeyboardClick($event, ERASE)"
      >
        <BackspaceOutlined />
      </SC_Key>
    </SC_Keypad>
  </SC_PinPad>
</template>

<script setup lang="ts">
import { BackspaceOutlined } from '@/components/icons'
import { SC_Key, SC_KeyGap, SC_Keypad, SC_PinDot, SC_PinDots, SC_PinPad } from './styled'
const props = withDefaults(
  defineProps<{
    length: number
    disabled?: boolean
    /** Цифры, Backspace и Esc с клавиатуры компьютера. */
    keyboard?: boolean
    compact?: boolean
  }>(),
  { disabled: false, keyboard: false, compact: false }
)
const emit = defineEmits<{ complete: [code: string] }>()
import { usePinPad } from '@/features/settings/lock/use-pin-pad'
const { t, TOP_DIGITS, ERASE, value, error, shake, onPointerDown, onKeyboardClick, fail, clear } =
  usePinPad(props, emit)
defineExpose({ fail, clear })
</script>
