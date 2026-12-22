<template>
  <!-- Свёрнутые загрузки, как плашка творческой студии YouTube: видна на любой
       странице, пока что-то грузится или только что загрузилось. -->
  <SC_Panel v-if="visible" :aria-label="t('videoStudio.panelTitle')">
    <SC_PanelHeader>
      <SC_PanelTitle>{{ headerText }}</SC_PanelTitle>
      <SC_IconButton
        type="button"
        :aria-label="store.panelCollapsed ? t('videoStudio.expand') : t('videoStudio.collapse')"
        :aria-expanded="!store.panelCollapsed"
        @click="store.panelCollapsed = !store.panelCollapsed"
      >
        <CaretUpOutlined v-if="store.panelCollapsed" />
        <CaretDownOutlined v-else />
      </SC_IconButton>
      <SC_IconButton
        type="button"
        :aria-label="t('videoStudio.closePanel')"
        @click="store.hidePanel()"
      >
        <CloseOutlined />
      </SC_IconButton>
    </SC_PanelHeader>
    <SC_List v-if="!store.panelCollapsed">
      <SC_Row v-for="job in store.jobs" :key="job.id">
        <SC_RowMain type="button" @click="store.openDialog(job.id)">
          <SC_RowTitle>{{ job.title.trim() || job.fileName }}</SC_RowTitle>
          <SC_RowStatus :class="{ error: job.status === 'error' || job.postStatus === 'error' }">{{
            statusOf(job)
          }}</SC_RowStatus>
          <Progress
            v-if="isActive(job)"
            :percent="job.progress"
            :show-info="false"
            size="small"
            status="active"
          />
        </SC_RowMain>
        <!-- Пост к ролику пишут в его окне: «Опубликовать» открывает его. -->
        <SC_RowAction
          v-if="job.status === 'done' && job.postStatus !== 'sending'"
          type="button"
          @click="store.openDialog(job.id)"
        >
          {{ t('postComposer.publish') }}
        </SC_RowAction>
      </SC_Row>
    </SC_List>
  </SC_Panel>
</template>

<script setup lang="ts">
import Progress from '@/components/progress'
import { CaretDownOutlined, CaretUpOutlined, CloseOutlined } from '@/components/icons'
import {
  SC_Panel,
  SC_PanelHeader,
  SC_PanelTitle,
  SC_IconButton,
  SC_List,
  SC_Row,
  SC_RowMain,
  SC_RowTitle,
  SC_RowStatus,
  SC_RowAction,
} from './uploads-panel.styled'

import { useUploadsPanel } from '@/features/media/studio/use-uploads-panel'
const { t, store, visible, isActive, headerText, statusOf } = useUploadsPanel()
</script>
