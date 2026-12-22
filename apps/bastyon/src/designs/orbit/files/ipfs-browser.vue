<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { X } from '@lucide/vue'
import { useIpfsBrowser } from '@/features/ipfs/use-ipfs-browser'
import { useOpenIpfs } from '../media/use-open-ipfs'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Form } from './styled'
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const open = useOpenIpfs()
const input = ref<HTMLInputElement>()
const { address, error, recent, forgetRecent, go } = useIpfsBrowser(
  () => true,
  () => input.value?.focus(),
  (link) => {
    emit('close')
    open(link)
  }
)
</script>
<template>
  <OrbitDialog :open="true" :title="t('header.ipfsBrowserTitle')" @update:open="emit('close')">
    <SC_Form>
      <form @submit.prevent="go(address)">
        <input
          ref="input"
          v-model="address"
          :placeholder="t('header.ipfsBrowserPlaceholder')"
          :aria-label="t('header.ipfsBrowserPlaceholder')"
          autocomplete="off"
          spellcheck="false"
        />
        <p v-if="error" role="alert">{{ error }}</p>
        <p>{{ t('header.ipfsBrowserHint') }}</p>
        <OrbitButton type="submit">{{ t('header.ipfsBrowserOpen') }}</OrbitButton>
      </form>
      <strong v-if="recent.length">{{ t('header.ipfsBrowserRecent') }}</strong>
      <div v-for="item in recent" :key="item" class="line">
        <button class="recent" type="button" :title="item" @click="go(item)">{{ item }}</button>
        <OrbitButton
          variant="ghost"
          :icon-label="t('header.ipfsBrowserForget')"
          @click="recent = forgetRecent(item)"
          ><X :size="18"
        /></OrbitButton>
      </div>
    </SC_Form>
  </OrbitDialog>
</template>
