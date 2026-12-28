<template>
  <Modal :open="viewer.open" :title="title" :footer="null" :width="760" @cancel="viewer.close()">
    <SC_ViewerBody>
      <SC_Address v-if="current">{{ ipfsAddress(current) }}</SC_Address>
      <SC_Note v-if="nameText">{{ nameText }}</SC_Note>

      <SC_Status v-if="phase === 'loading'" role="status">
        <Spin />
        <SC_StatusText>
          <SC_StatusHeading>{{ loadingHeading }}</SC_StatusHeading>
          <SC_StatusDetail v-if="loadingDetail">{{ loadingDetail }}</SC_StatusDetail>
        </SC_StatusText>
      </SC_Status>

      <SC_Status v-else-if="phase === 'error'" role="alert">
        <SC_StatusText>
          <SC_StatusHeading>{{ failure.heading }}</SC_StatusHeading>
          <SC_StatusDetail>{{ failure.detail }}</SC_StatusDetail>
        </SC_StatusText>
      </SC_Status>

      <template v-else-if="phase === 'file' && file">
        <SC_Preview v-if="preview && preview.kind !== 'text'">
          <img v-if="preview.kind === 'image'" :src="preview.url" :alt="file.name" />
          <video v-else-if="preview.kind === 'video'" :src="preview.url" controls playsinline />
          <audio v-else :src="preview.url" controls />
        </SC_Preview>
        <SC_Preview v-else-if="preview">
          <SC_Text>{{ preview.text }}</SC_Text>
        </SC_Preview>
        <SC_FileCard v-else>
          <FileOutlined />
          <SC_FileCardText>
            <span>{{ file.name }}</span>
            <SC_Note>{{ formatFileSize(file.size) }}</SC_Note>
          </SC_FileCardText>
        </SC_FileCard>
        <SC_Note v-if="preview?.cut">{{ t('header.ipfsViewerTextCut') }}</SC_Note>
        <SC_Note v-else-if="!preview">{{ noPreviewText }}</SC_Note>
        <SC_Note>{{ t('header.ipfsViewerVerified') }}</SC_Note>
      </template>

      <template v-else-if="phase === 'directory'">
        <SC_Note v-if="isSite">{{ t('header.ipfsViewerSiteHint') }}</SC_Note>
        <SC_Note v-if="!entries.length">{{ t('header.ipfsViewerFolderEmpty') }}</SC_Note>
        <SC_EntryList v-else>
          <li v-for="entry in entries" :key="entry.name">
            <SC_EntryButton type="button" :title="entry.name" @click="enter(entry.name)">
              <FolderOutlined v-if="entry.kind === 'directory'" />
              <FileOutlined v-else />
              <SC_EntryName>{{ entry.name }}</SC_EntryName>
              <SC_EntrySize v-if="entry.kind !== 'directory'">
                {{ formatFileSize(entry.size) }}
              </SC_EntrySize>
            </SC_EntryButton>
          </li>
        </SC_EntryList>
        <SC_Note v-if="truncated">
          {{ t('header.ipfsViewerFolderTruncated', { n: entries.length }) }}
        </SC_Note>
      </template>

      <SC_Note v-if="saveText" role="status">{{ saveText }}</SC_Note>

      <SC_Actions>
        <Button v-if="history.length" @click="back">
          <ArrowLeftIcon />
          {{ t('header.ipfsViewerBack') }}
        </Button>
        <SC_Spacer />
        <Button v-if="current" @click="openInBrowser">
          {{ isSite ? t('header.ipfsViewerOpenSite') : t('header.ipfsViewerOpenBrowser') }}
        </Button>
        <Button v-if="phase === 'error' && failure.retryable" type="primary" @click="retry">{{
          t('header.ipfsViewerRetry')
        }}</Button>
        <Button v-if="saving" @click="cancelSave">{{ t('header.ipfsSaveCancel') }}</Button>
        <Button v-else-if="phase === 'file'" type="primary" @click="save">
          <DownloadOutlined />
          {{ t('header.ipfsWebDownloadBtn') }}
        </Button>
      </SC_Actions>
    </SC_ViewerBody>
  </Modal>
</template>

<script setup lang="ts">
// Окно просмотра IPFS-ссылок, когда своей ноды нет: веб, телефон и компьютер
// без модуля. Содержимое качает узел IPFS в самом приложении, каждый блок
// сверяется со своим CID. Картинку, звук, видео и текст окно показывает из уже
// проверенных байт, папку — списком, остальное предлагает скачать. Сайты (и
// всё остальное по желанию) открываются в браузере через inbrowser.link: чужой
// HTML на origin приложения открывать нельзя.
import { useIpfsViewer } from '@/features/ipfs/use-ipfs-viewer'
import { useI18n } from 'vue-i18n'
import { ipfsAddress } from '@/helpers/ipfs/ipfs-recent'
import { formatFileSize } from '@/helpers/common/format-file-size'
import Modal from '@/components/modal'
import Spin from '@/components/spin'
import Button from '@/components/button'
import { ArrowLeftIcon, DownloadOutlined, FileOutlined, FolderOutlined } from '@/components/icons'
import {
  SC_Actions,
  SC_Address,
  SC_EntryButton,
  SC_EntryList,
  SC_EntryName,
  SC_EntrySize,
  SC_FileCard,
  SC_FileCardText,
  SC_Note,
  SC_Preview,
  SC_Spacer,
  SC_Status,
  SC_StatusDetail,
  SC_StatusHeading,
  SC_StatusText,
  SC_Text,
  SC_ViewerBody,
} from './ipfs-node-viewer.styled'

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
