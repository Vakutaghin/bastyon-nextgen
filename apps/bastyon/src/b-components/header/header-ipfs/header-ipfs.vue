<template>
  <Dropdown v-model:open="visible" :trigger="['click']" placement="bottomRight">
    <SC_IpfsWrapper
      v-key-activate="{ popup: true }"
      :variant="variant"
      role="button"
      tabindex="0"
      :aria-label="`IPFS: ${statusLine}`"
      aria-haspopup="true"
      :aria-expanded="visible ? 'true' : 'false'"
      @click="onTriggerClick"
    >
      <LoadingOutlined v-if="variant === 'busy'" spin />
      <WarningFilled v-else-if="variant === 'failed'" />
      <!-- Выключен — серый глобус, запущен — тот же глобус зелёным (цвет у SC_IpfsWrapper). -->
      <GlobalOutlined v-else />
    </SC_IpfsWrapper>

    <template #overlay>
      <SC_IpfsMenu @click.stop @mousedown.stop>
        <SC_IpfsRow>
          <SC_IpfsTitle>IPFS <HelpLink topic="ipfs-module" /></SC_IpfsTitle>
        </SC_IpfsRow>

        <SC_IpfsStatusLine>{{ statusLine }}</SC_IpfsStatusLine>

        <SC_IpfsProgressOuter v-if="showProgress">
          <SC_IpfsProgressInner :pct="progressPct" />
        </SC_IpfsProgressOuter>

        <SC_IpfsActions>
          <Button v-if="status === 'running'" size="small" @click="ipfs.stop()">
            {{ t('header.ipfsStopBtn') }}
          </Button>
          <Button v-else size="small" type="primary" :loading="busy" @click="onEnable">
            {{ installed ? t('header.ipfsStartBtn') : t('header.ipfsInstallBtn') }}
          </Button>
          <Button v-if="status === 'installing'" size="small" @click="ipfs.abortInstall()">
            {{ t('header.ipfsAbortInstall') }}
          </Button>

          <!-- Публикация, список опубликованного и удалённый pin — на странице «Мои файлы». -->
          <Button size="small" @click="openMyFiles">
            {{ t('header.ipfsMyFilesBtn') }}
          </Button>

          <Button size="small" @click="openBrowser">
            {{ t('header.ipfsBrowserBtn') }}
          </Button>
        </SC_IpfsActions>

        <SC_IpfsHint>{{ t('header.ipfsMenuHint') }}</SC_IpfsHint>
      </SC_IpfsMenu>
    </template>
  </Dropdown>

  <IpfsBrowserDialog :open="browserOpen" @close="browserOpen = false" />
</template>

<script setup lang="ts">
import IpfsBrowserDialog from './ipfs-browser-dialog.vue'
import Modal from '@/components/modal'
import Dropdown from '@/components/dropdown'
import Button from '@/components/button'
import { GlobalOutlined, LoadingOutlined, WarningFilled } from '@/components/icons'
import {
  SC_IpfsWrapper,
  SC_IpfsMenu,
  SC_IpfsRow,
  SC_IpfsTitle,
  SC_IpfsStatusLine,
  SC_IpfsProgressOuter,
  SC_IpfsProgressInner,
  SC_IpfsActions,
  SC_IpfsHint,
} from './styled'
import HelpLink from '@/b-components/help/help-link.vue'
import { vKeyActivate } from '@/helpers/a11y/key-activate'
import { useIpfsControls } from '@/features/settings/use-ipfs-controls'
const {
  t,
  visible,
  variant,
  statusLine,
  onTriggerClick,
  showProgress,
  progressPct,
  status,
  ipfs,
  busy,
  onEnable,
  installed,
  openMyFiles,
  openBrowser,
  browserOpen,
} = useIpfsControls((o) => Modal.info(o))
</script>
