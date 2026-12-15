<template>
  <!-- Только своя обложка автора: без неё, как и если она не загрузилась, полосы
       нет (раньше — заглушка или размытый аватар). -->
  <SC_ProfileCover v-if="coverUrl && !failed" data-testid="profile-cover">
    <!-- URL из блокчейна — только в атрибут src после safeHttpImageUrl, не в CSS (V16). -->
    <SC_CoverImage :src="coverUrl" alt="" aria-hidden="true" @error="failed = true" />
  </SC_ProfileCover>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { SC_ProfileCover, SC_CoverImage } from './styled'
import { profileCover } from '@/features/profile/metadata'
import type { UserProfile } from '@/types/rpc-responses/user-get'

const props = defineProps<{ profile?: UserProfile | null }>()
const coverUrl = computed(() => profileCover(props.profile))
const failed = ref(false)
watch(coverUrl, () => {
  failed.value = false
})
</script>
