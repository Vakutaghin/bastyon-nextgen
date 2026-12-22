<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Copy } from '@lucide/vue'
import { usePermanentLink } from '@/features/ipfs/use-permanent-link'
import type { IpfsShare } from '@/stores/ipfs-store'
import type { OwnName } from '@/stores/ipns-names-store'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Form } from './styled'
const props = defineProps<{ entry: OwnName; target: string; files: IpfsShare[]; busy: boolean }>()
const emit = defineEmits<{ close: []; copy: []; point: [file: IpfsShare] }>()
const { t } = useI18n()
const { qr, next, link, options, apply } = usePermanentLink(props, (file) => emit('point', file))
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('myFiles.permanent.title')"
    :persistent="busy"
    @update:open="emit('close')"
  >
    <SC_Form>
      <p>{{ t('myFiles.permanent.lead') }}</p>
      <strong>{{ t('myFiles.permanent.pointsTo', { name: target }) }}</strong>
      <img v-if="qr" :src="qr" :alt="t('myFiles.permanent.qr')" width="176" height="176" />
      <div class="line">
        <input readonly :value="link" :aria-label="t('myFiles.permanent.title')" />
        <OrbitButton
          variant="soft"
          :icon-label="t('myFiles.permanent.copy')"
          :title="t('myFiles.permanent.copy')"
          @click="emit('copy')"
          ><Copy :size="18"
        /></OrbitButton>
      </div>
      <strong>{{ t('myFiles.permanent.update') }}</strong>
      <p>{{ t('myFiles.permanent.updateLead') }}</p>
      <select
        v-if="options.length"
        v-model="next"
        :disabled="busy"
        :aria-label="t('myFiles.permanent.choose')"
      >
        <option disabled :value="undefined">{{ t('myFiles.permanent.choose') }}</option>
        <option v-for="item in options" :key="item.value" :value="item.value">
          {{ item.label }}
        </option>
      </select>
      <p v-else>{{ t('myFiles.permanent.noOther') }}</p>
    </SC_Form>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="busy" @click="emit('close')">{{
        t('common.close')
      }}</OrbitButton>
      <OrbitButton :disabled="!next" :busy="busy" @click="apply">{{
        t('myFiles.permanent.apply')
      }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
