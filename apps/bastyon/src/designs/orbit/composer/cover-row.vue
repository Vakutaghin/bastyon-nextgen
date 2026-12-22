<script setup lang="ts">
import { ref, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTorMedia } from '@/composables/use-tor-media'
import type { CoverPickerProps, CoverPickerEvents } from '@/features/media/use-cover-picker'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
const Picker = defineAsyncComponent(() => import('./cover-picker.vue'))
const props = defineProps<CoverPickerProps>()
const emit = defineEmits<CoverPickerEvents>()
const open = ref(false)
const { t } = useI18n()
const { imageBlocked } = useTorMedia()
</script>
<template>
  <div class="row">
    <img
      class="thumb"
      v-if="cover.url && (!imageBlocked || cover.url.startsWith('blob:'))"
      :src="cover.url"
      alt=""
      referrerpolicy="no-referrer"
    />
    <span>{{ t(cover.status === 'error' ? 'videoCover.saveFailed' : 'videoCover.title') }}</span>
    <OrbitButton variant="soft" :disabled="disabled" @click="open = true">{{
      t('videoCover.change')
    }}</OrbitButton>
  </div>
  <OrbitDialog
    :placement="!cover.audio ? 'cover' : undefined"
    v-if="open"
    v-model:open="open"
    :title="t('videoCover.title')"
  >
    <Picker
      v-bind="props"
      @pick="(image, source, time) => emit('pick', image, source, time)"
      @retry="emit('retry')"
    />
    <template #actions
      ><OrbitButton @click="open = false">{{ t('videoCover.done') }}</OrbitButton></template
    >
  </OrbitDialog>
</template>
