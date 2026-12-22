<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Star, Trash2 } from '@lucide/vue'
import { miniAppImage } from '@/mini-apps/catalog/mini-app-image'
import { useTorMedia } from '@/composables/use-tor-media'
import OrbitButton from '../controls/orbit-button.vue'
const props = defineProps<{
  name: string
  description?: string
  icon?: string
  favorite: boolean
  builtIn?: boolean
  removable?: boolean
}>()
const emit = defineEmits<{ open: []; toggle: []; remove: [] }>()
const { t } = useI18n()
const { imageBlocked } = useTorMedia()
const failed = ref(false)
const image = computed(() => miniAppImage(props.icon, imageBlocked.value))
watch(image, () => {
  failed.value = false
})
const action = computed(() =>
  t(props.favorite ? 'miniapps.removeFromFavorites' : 'miniapps.addToFavorites')
)
</script>
<template>
  <article>
    <button type="button" class="launch" :data-app-name="name" @click="emit('open')">
      <img
        v-if="image && !failed"
        :src="image"
        loading="lazy"
        alt=""
        referrerpolicy="no-referrer"
        @error="failed = true"
      />
      <b v-else aria-hidden="true">{{ name.slice(0, 2).toUpperCase() }}</b>
      <strong>{{ name }}</strong>
      <small v-if="description" :title="description">{{ description }}</small>
      <span v-if="builtIn" class="built-in"
        >{{ t('miniapps.builtIn') }} <strong>{{ t('miniapps.openApp') }}</strong></span
      >
    </button>
    <div v-if="!builtIn" class="buttons">
      <OrbitButton
        v-if="removable"
        :icon-label="t('miniapps.deleteApp')"
        :title="t('miniapps.deleteApp')"
        variant="ghost"
        @click="emit('remove')"
        ><Trash2 :size="18"
      /></OrbitButton>
      <OrbitButton
        :icon-label="action"
        :title="action"
        :aria-pressed="favorite"
        variant="ghost"
        @click="emit('toggle')"
        ><Star :size="19" :fill="favorite ? 'currentColor' : 'none'"
      /></OrbitButton>
    </div>
  </article>
</template>
