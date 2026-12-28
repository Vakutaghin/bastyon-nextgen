<script setup lang="ts">
import { useIpfsViewer } from '@/features/ipfs/use-ipfs-viewer'
import { useI18n } from 'vue-i18n'
import { ipfsAddress } from '@/helpers/ipfs/ipfs-recent'
import { formatFileSize } from '@/helpers/common/format-file-size'
import { File, Folder, Download } from '@lucide/vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitSkeleton from '../loader/orbit-skeleton.vue'
import { SC_Viewer } from './ipfs.styled'
const { t } = useI18n()
const {
  viewer,
  title,
  current,
  nameText,
  phase,
  loadingHeading,
  loadingDetail,
  failure,
  retry,
  file,
  preview,
  noPreviewText,
  isSite,
  entries,
  enter,
  truncated,
  saveText,
  history,
  back,
  openInBrowser,
  saving,
  cancelSave,
  save,
} = useIpfsViewer()
</script>
<template>
  <OrbitDialog :open="viewer.open" placement="reader" :title="title" @update:open="viewer.close()">
    <SC_Viewer>
      <small v-if="current">{{ ipfsAddress(current) }}</small>
      <small v-if="nameText">{{ nameText }}</small>
      <div v-if="phase === 'loading'" role="status">
        {{ loadingHeading }} {{ loadingDetail }}<OrbitSkeleton :rows="1" />
      </div>
      <div v-else-if="phase === 'error'" role="alert">
        <strong>{{ failure.heading }}</strong>
        <p>{{ failure.detail }}</p>
      </div>
      <template v-else-if="phase === 'file' && file">
        <img v-if="preview?.kind === 'image'" :src="preview.url" :alt="file.name" />
        <video v-else-if="preview?.kind === 'video'" :src="preview.url" controls playsinline />
        <audio v-else-if="preview?.kind === 'audio'" :src="preview.url" controls />
        <pre v-else-if="preview">{{ preview.text }}</pre>
        <p v-else>{{ file.name }} ({{ formatFileSize(file.size) }}) {{ noPreviewText }}</p>
        <small v-if="preview?.cut">{{ t('header.ipfsViewerTextCut') }}</small>
        <small>{{ t('header.ipfsViewerVerified') }}</small>
      </template>
      <template v-else-if="phase === 'directory'">
        <small v-if="isSite">{{ t('header.ipfsViewerSiteHint') }}</small>
        <p v-if="!entries.length">{{ t('header.ipfsViewerFolderEmpty') }}</p>
        <button v-for="item in entries" :key="item.name" type="button" @click="enter(item.name)">
          <Folder v-if="item.kind === 'directory'" :size="18" /><File v-else :size="18" />
          <span>{{ item.name }}</span
          ><small v-if="item.kind !== 'directory'">{{ formatFileSize(item.size) }}</small>
        </button>
        <small v-if="truncated">{{
          t('header.ipfsViewerFolderTruncated', { n: entries.length })
        }}</small>
      </template>
      <small v-if="saveText" role="status">{{ saveText }}</small>
    </SC_Viewer>
    <template #actions>
      <OrbitButton v-if="history.length" variant="ghost" @click="back">{{
        t('header.ipfsViewerBack')
      }}</OrbitButton>
      <OrbitButton v-if="current" variant="soft" @click="openInBrowser">{{
        t(isSite ? 'header.ipfsViewerOpenSite' : 'header.ipfsViewerOpenBrowser')
      }}</OrbitButton>
      <OrbitButton v-if="phase === 'error' && failure.retryable" @click="retry">{{
        t('header.ipfsViewerRetry')
      }}</OrbitButton>
      <OrbitButton v-if="saving" @click="cancelSave">{{ t('header.ipfsSaveCancel') }}</OrbitButton>
      <OrbitButton v-else-if="phase === 'file'" @click="save"
        ><Download :size="18" />{{ t('header.ipfsWebDownloadBtn') }}</OrbitButton
      >
    </template>
  </OrbitDialog>
</template>
