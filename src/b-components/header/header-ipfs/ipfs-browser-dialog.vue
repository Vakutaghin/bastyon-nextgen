<template>
  <!-- IPFS-браузер: адресная строка для ссылки IPFS. Содержимое открывается в
       отдельном окне-просмотрщике, как по клику: там чужие сайты, и строки,
       которую страница могла бы подделать, там нет. -->
  <Modal
    :open="open"
    :title="t('header.ipfsBrowserTitle')"
    :footer="null"
    :width="560"
    @cancel="emit('close')"
  >
    <SC_BrowserBody>
      <SC_BrowserBar @submit.prevent="go(address)">
        <Input
          ref="inputRef"
          v-model:value="address"
          :placeholder="t('header.ipfsBrowserPlaceholder')"
          :aria-label="t('header.ipfsBrowserPlaceholder')"
          :status="error ? 'error' : undefined"
          allow-clear
          autocomplete="off"
          spellcheck="false"
        />
        <Button type="primary" html-type="submit">{{ t('header.ipfsBrowserOpen') }}</Button>
      </SC_BrowserBar>
      <SC_BrowserError v-if="error" role="alert">{{ error }}</SC_BrowserError>
      <SC_BrowserHint>{{ t('header.ipfsBrowserHint') }}</SC_BrowserHint>

      <template v-if="recent.length">
        <SC_RecentTitle>{{ t('header.ipfsBrowserRecent') }}</SC_RecentTitle>
        <SC_RecentList>
          <SC_RecentItem v-for="item in recent" :key="item">
            <SC_RecentLink type="button" :title="item" @click="go(item)">{{ item }}</SC_RecentLink>
            <SC_RecentForget
              type="button"
              :aria-label="t('header.ipfsBrowserForget')"
              :title="t('header.ipfsBrowserForget')"
              @click="recent = forgetRecent(item)"
            >
              <CloseOutlined />
            </SC_RecentForget>
          </SC_RecentItem>
        </SC_RecentList>
      </template>
    </SC_BrowserBody>
  </Modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Modal from '@/components/modal'
import Input from '@/components/input'
import Button from '@/components/button'
import { CloseOutlined } from '@/components/icons'
import { openIpfsViewer } from '@/composables/use-ipfs-links'
import { useIpfsBrowser } from '@/features/ipfs/use-ipfs-browser'
import {
  SC_BrowserBar,
  SC_BrowserBody,
  SC_BrowserError,
  SC_BrowserHint,
  SC_RecentForget,
  SC_RecentItem,
  SC_RecentLink,
  SC_RecentList,
  SC_RecentTitle,
} from './ipfs-browser-dialog.styled'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const inputRef = ref<{ focus: () => void } | null>(null)
const { address, error, recent, forgetRecent, go } = useIpfsBrowser(
  () => props.open,
  () => inputRef.value?.focus(),
  (link) => {
    emit('close')
    void openIpfsViewer(link.target, link.secret, link.size)
  }
)
</script>
