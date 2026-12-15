<template>
  <!-- Под Tor iframe мини-аппы грузился бы напрямую с её хоста, с реальным IP (V21). -->
  <SC_Error v-if="mediaBlocked">
    <TorBlockedNotice :message="t('torMedia.miniAppBlocked')" />
  </SC_Error>
  <SC_Frame v-else-if="app">
    <SC_IframeWrap>
      <!--
        :key="frameKey" — принудительный re-mount iframe при смене src.
        credentialless — обязательно для cross-origin миниапп под нашим COEP credentialless.
      -->
      <SC_Iframe
        :key="frameKey"
        ref="iframeRef"
        :src="iframeSrc"
        credentialless
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        :allow="iframeAllow"
        referrerpolicy="no-referrer"
        allowfullscreen
        @load="onIframeLoad"
        @error="onIframeError"
      />
      <SC_Loader v-if="iframeStatus !== 'ready'" :class="{ broken }">
        <SC_LoaderIcon :src="app.icon" :alt="app.manifest.name" />
        <SC_LoaderText>{{ loaderText }}</SC_LoaderText>
        <template v-if="broken">
          <SC_LoadMoreBtn type="button" @click="attempt++">{{ t('help.retry') }}</SC_LoadMoreBtn>
          <SC_LoadMoreBtn type="button" @click="leave">{{ t('miniapps.close') }}</SC_LoadMoreBtn>
        </template>
      </SC_Loader>
    </SC_IframeWrap>
  </SC_Frame>

  <SC_Error v-else-if="resolving" role="status">{{ t('miniapps.loading') }}</SC_Error>
  <SC_Error v-else> {{ t('miniapps.appNotFound') }} </SC_Error>

  <!-- Выход в Bastyon — лепесток справа сверху, при любом состоянии: шапку
       приложения страница прячет всегда, и без него из «не найдено» или
       «заблокировано под Tor» выйти было нечем. Первые секунды он раскрыт
       с подписью, потом остаётся «язычок». -->
  <SC_ClosePetal
    type="button"
    :class="{ open: showHint }"
    :title="app ? t('miniapps.closeAppTitle', { name: app.manifest.name }) : t('miniapps.close')"
    data-testid="miniapp-close"
    @click="askClose"
  >
    <SC_ClosePetalIcon>
      <CloseOutlined />
    </SC_ClosePetalIcon>
    <SC_ClosePetalLabel>{{ t('miniapps.close') }}</SC_ClosePetalLabel>
  </SC_ClosePetal>
</template>

<script setup lang="ts">
import { CloseOutlined } from '@/components/icons'
import { SC_LoadMoreBtn } from './mini-apps-grid.styled'
import TorBlockedNotice from '@/components/tor-blocked-notice'
import {
  SC_Frame,
  SC_IframeWrap,
  SC_Iframe,
  SC_Loader,
  SC_LoaderIcon,
  SC_LoaderText,
  SC_Error,
  SC_ClosePetal,
  SC_ClosePetalLabel,
  SC_ClosePetalIcon,
} from './mini-app-frame.styled'

const props = defineProps<{
  appId: string
  resolving?: boolean
  innerPath?: string
}>()
import { useMiniAppFrame } from '@/features/mini-apps/use-mini-app-frame'
const {
  t,
  app,
  mediaBlocked,
  attempt,
  iframeStatus,
  broken,
  loaderText,
  iframeSrc,
  frameKey,
  iframeAllow,
  onIframeLoad,
  onIframeError,
  showHint,
  leave,
  askClose,
} = useMiniAppFrame(props)
</script>
