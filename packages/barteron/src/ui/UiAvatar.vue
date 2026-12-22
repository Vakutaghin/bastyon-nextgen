<script setup lang="ts">
import { vMarketSrc } from '../runtime/image'
import { computed, ref, watch } from 'vue'
import { useMarketI18n as useI18n } from '../i18n'
import { avatarColor, initials } from './avatar'
import UiIcon from './UiIcon.vue'

const props = withDefaults(
  defineProps<{
    name?: string
    src?: string | null
    /** 96 / 72 — profile head; 64 / 56 / 48 / 40 / 32 / 24 */
    size?: 24 | 32 | 40 | 48 | 56 | 64 | 72 | 96
    /** Picks the colour; use the address so the colour does not change with the name. */
    seed?: string
    role?: 'guarantor' | 'moderator'
  }>(),
  { size: 48 }
)

const { t } = useI18n()
const failed = ref(false)
watch(
  () => props.src,
  () => (failed.value = false)
)

const FONT: Record<number, number> = {
  24: 11,
  32: 13,
  40: 15,
  48: 18,
  56: 20,
  64: 24,
  72: 26,
  96: 34,
}
const color = computed(() => avatarColor(props.seed ?? props.name))
const text = computed(() => initials(props.name))
const showImage = computed(() => !!props.src && !failed.value)
/** Role mark: 28 on the profile head, 20 from 48 up, 16 below. */
const badge = computed(() => (props.size >= 72 ? 28 : props.size >= 48 ? 20 : 16))
</script>

<template>
  <span class="ui-avatar" :style="{ width: `${size}px`, height: `${size}px` }">
    <img
      v-if="showImage"
      v-market-src="src!"
      class="ui-avatar__img"
      alt=""
      loading="lazy"
      @error="failed = true"
    />
    <span
      v-else
      class="ui-avatar__initials"
      :style="{ background: color.bg, color: color.fg, fontSize: `${FONT[size]}px` }"
      aria-hidden="true"
    >
      {{ text }}
    </span>
    <span
      v-if="role"
      class="ui-avatar__role"
      :class="`ui-avatar__role--${role}`"
      :style="{ width: badge + 'px', height: badge + 'px' }"
      role="img"
      :aria-label="t(`ui.role.${role}`)"
    >
      <UiIcon
        :name="role === 'guarantor' ? 'check' : 'shield-fill'"
        :size="Math.round(badge * (role === 'guarantor' ? 0.55 : 0.6))"
        :stroke="3"
      />
    </span>
  </span>
</template>

<style scoped>
.ui-avatar {
  position: relative;
  flex: none;
  display: inline-block;
}

.ui-avatar__img,
.ui-avatar__initials {
  width: 100%;
  height: 100%;
  border-radius: var(--radius-full);
}

.ui-avatar__img {
  object-fit: cover;
  background: var(--photo);
}

.ui-avatar__initials {
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  line-height: 1;
}

.ui-avatar__role {
  position: absolute;
  right: -2px;
  bottom: -2px;
  box-sizing: border-box;
  border-radius: var(--radius-full);
  border: 2px solid var(--surface);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
}

.ui-avatar__role--guarantor {
  background: var(--success);
}

/*
 * Not drawn in the prototype. The moderator mark differs from the guarantor's
 * in shape (rounded square, not a circle), colour (brand violet, not green)
 * and glyph (shield, not a check), so it reads without colour too.
 */
.ui-avatar__role--moderator {
  border-radius: 6px;
  background: var(--primary);
}
</style>
