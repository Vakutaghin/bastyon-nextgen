<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BadgeCheck, Crown, Flag } from '@lucide/vue'
import type { UserMark } from '@/helpers/profile/user-mark'
import { useTorMedia } from '@/composables/use-tor-media'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { SC_Summary } from './summary.styled'
const props = defineProps<{
  title: string
  detail?: string
  image?: string | null
  mark?: UserMark | null
}>()
const { t } = useI18n()
const { mediaBlocked } = useTorMedia()
const broken = ref(false)
const src = computed(() => (mediaBlocked.value ? null : safeHttpImageUrl(props.image)))
watch(src, () => {
  broken.value = false
})
</script>
<template>
  <SC_Summary>
    <span class="symbol" aria-hidden="true">
      <img
        v-if="src && !broken"
        :src="src"
        alt=""
        referrerpolicy="no-referrer"
        loading="lazy"
        @error="broken = true"
      />
      <slot v-else name="icon">{{ title.charAt(0).toUpperCase() }}</slot>
    </span>
    <span class="text">
      <strong
        ><span>{{ title }}</span
        ><span v-if="mark" class="badge" role="img" :aria-label="t(`profile.badges.${mark}`)"
          ><BadgeCheck v-if="mark === 'verified'" :size="16" /><Crown
            v-else-if="mark === 'moderator'"
            :size="16" /><Flag v-else :size="16" /></span
        ><slot name="badge"
      /></strong>
      <slot name="detail"
        ><small v-if="detail">{{ detail }}</small></slot
      >
    </span>
  </SC_Summary>
</template>
