<script setup lang="ts">
import { useUpdatePrompt } from '@/features/settings/use-update-prompt'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSwitch from '../controls/orbit-switch.vue'
import { SC_Panel } from './styled'
const props = defineProps<{ automatic: boolean }>()
const {
  t,
  shouldPrompt,
  available,
  currentVersion,
  publishedLabel,
  installing,
  progressPercent,
  progressLabel,
  hint,
  skipThis,
  onLater,
  installsItself,
  onInstall,
  onDownload,
  onOpenChange,
} = useUpdatePrompt(props.automatic)
</script>
<template>
  <OrbitDialog
    placement="form"
    v-if="available && shouldPrompt"
    :open="true"
    :title="t('update.title')"
    :persistent="installing"
    @update:open="onOpenChange"
  >
    <SC_Panel>
      <strong>{{ t('update.available', { version: available.tag }) }}</strong>
      <p>{{ t('update.current', { version: currentVersion }) }}</p>
      <p v-if="publishedLabel">{{ t('update.published', { date: publishedLabel }) }}</p>
      <template v-if="installing"
        ><progress max="100" :value="progressPercent" :aria-label="progressLabel" />
        <p role="status">{{ progressLabel }}</p></template
      >
      <p v-else>{{ hint }}</p>
      <OrbitSwitch v-model="skipThis" :disabled="installing" :label="t('update.skip')" />
    </SC_Panel>
    <template #actions>
      <OrbitButton variant="ghost" :disabled="installing" @click="onLater">{{
        t(skipThis ? 'common.close' : 'update.later')
      }}</OrbitButton>
      <OrbitButton v-if="installsItself" :busy="installing" @click="onInstall">{{
        t('update.install')
      }}</OrbitButton>
      <OrbitButton v-else @click="onDownload">{{ t('update.download') }}</OrbitButton>
    </template>
  </OrbitDialog>
</template>
