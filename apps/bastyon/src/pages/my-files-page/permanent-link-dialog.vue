<template>
  <!-- Постоянная ссылка: сама ссылка, QR и перевод на новую версию файла. -->
  <Modal
    :open="!!entry"
    :title="t('myFiles.permanent.title')"
    :footer="null"
    :width="520"
    @cancel="emit('close')"
  >
    <SC_LinkBody v-if="entry">
      <SC_LinkNote>{{ t('myFiles.permanent.lead') }}</SC_LinkNote>
      <SC_LinkTarget>{{ t('myFiles.permanent.pointsTo', { name: target }) }}</SC_LinkTarget>

      <SC_LinkBar>
        <Input :value="link" readonly :aria-label="t('myFiles.permanent.title')" />
        <Button @click="emit('copy')">{{ t('myFiles.permanent.copy') }}</Button>
      </SC_LinkBar>

      <SC_LinkQr>
        <img v-if="qr" :src="qr" :alt="t('myFiles.permanent.qr')" />
      </SC_LinkQr>

      <SC_LinkSection>
        <SC_LinkHeading>{{ t('myFiles.permanent.update') }}</SC_LinkHeading>
        <SC_LinkNote>{{ t('myFiles.permanent.updateLead') }}</SC_LinkNote>
        <SC_LinkBar>
          <Select
            v-model:value="next"
            size="middle"
            :options="options"
            :placeholder="t('myFiles.permanent.choose')"
            :not-found-content="t('myFiles.permanent.noOther')"
            :aria-label="t('myFiles.permanent.update')"
          />
          <Button type="primary" :disabled="!next" :loading="busy" @click="apply">
            {{ t('myFiles.permanent.apply') }}
          </Button>
        </SC_LinkBar>
      </SC_LinkSection>
    </SC_LinkBody>
  </Modal>
</template>

<script setup lang="ts">
import { usePermanentLink } from '@/features/ipfs/use-permanent-link'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import Select from '@/components/select'
import Input from '@/components/input'
import Button from '@/components/button'
import type { IpfsShare } from '@/stores/ipfs-store'
import type { OwnName } from '@/stores/ipns-names-store'
import {
  SC_LinkBar,
  SC_LinkBody,
  SC_LinkHeading,
  SC_LinkNote,
  SC_LinkQr,
  SC_LinkSection,
  SC_LinkTarget,
} from './permanent-link-dialog.styled'

const props = defineProps<{
  entry: OwnName | null
  /** Куда ссылка ведёт сейчас — имя файла. */
  target: string
  /** Публичные файлы из «Моих файлов» — новые версии на выбор. */
  files: IpfsShare[]
  busy: boolean
}>()

const emit = defineEmits<{
  close: []
  copy: []
  point: [file: IpfsShare]
}>()

const { t } = useI18n()
const { qr, next, link, options, apply } = usePermanentLink(props, (file) => emit('point', file))
</script>
