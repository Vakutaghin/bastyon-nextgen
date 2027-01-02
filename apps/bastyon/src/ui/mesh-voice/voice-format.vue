<script setup lang="ts">
import UiSelect from '@/ui/select'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useReticulumStore } from '@/mesh/store/reticulum-store'
import { canDecodeCodec2, rates, type Rate } from '@/mesh/codec2/frames'
import { SC_Format } from './styled'

defineProps<{ disabled: boolean }>()
const format = defineModel<Rate | 'opus'>({ required: true })
const { t } = useI18n()
const rns = useReticulumStore()
const supported = computed(
  () => rns.codec2 && typeof OfflineAudioContext !== 'undefined' && canDecodeCodec2()
)
watch(
  supported,
  (ok) => {
    if (!ok) format.value = 'opus'
  },
  { immediate: true }
)
</script>
<template>
  <SC_Format v-if="supported">
    <UiSelect
      v-model:value="format"
      data-testid="lxmf-codec"
      :aria-label="t('mesh.chat.voiceFormat')"
      :title="t('mesh.chat.voiceFormat')"
      :disabled="disabled"
      :dropdown-match-select-width="false"
      :options="[
        { value: 'opus', label: 'Opus' },
        ...rates.map((rate) => ({
          value: rate,
          label: 'Codec2 ' + (rate === 700 ? '700C' : rate),
        })),
      ]"
    />
  </SC_Format>
</template>
