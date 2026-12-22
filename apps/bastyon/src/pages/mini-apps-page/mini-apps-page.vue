<template>
  <SC_Page>
    <SC_Title>{{ t('miniapps.pageTitle') }} <HelpLink topic="mini-apps" /></SC_Title>
    <SC_Subtitle>{{ t('miniapps.pageLead') }}</SC_Subtitle>
    <MiniAppsGrid />
  </SC_Page>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import MiniAppsGrid from '@/mini-apps/ui/mini-apps-grid.vue'
import { SC_Page, SC_Title, SC_Subtitle } from './mini-apps-page.styled'
import HelpLink from '@/b-components/help/help-link.vue'

const { t } = useI18n()
</script>
