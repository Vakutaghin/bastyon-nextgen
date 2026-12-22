<script setup lang="ts">
import { ref, watch } from 'vue'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { useTorMedia } from '@/composables/use-tor-media'
import { SC_Avatar } from './styled'
const props = defineProps<{ name: string; avatar?: string | null }>()
const { imageBlocked } = useTorMedia()
const failed = ref(false)
watch(
  () => props.avatar,
  () => (failed.value = false)
)
</script>
<template>
  <SC_Avatar aria-hidden="true">
    <img
      v-if="!imageBlocked && !failed && safeHttpImageUrl(avatar)"
      :src="safeHttpImageUrl(avatar) || undefined"
      referrerpolicy="no-referrer"
      alt=""
      @error="failed = true"
    />
    <template v-else>{{ name.charAt(0).toUpperCase() }}</template>
  </SC_Avatar>
</template>
