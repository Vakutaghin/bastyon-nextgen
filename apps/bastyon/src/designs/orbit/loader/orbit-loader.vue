<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { SC_Loader } from './styled'

const { t } = useI18n()
</script>

<template>
  <SC_Loader role="status" :aria-label="t('a11y.loading')">
    <i aria-hidden="true"></i>
    <i aria-hidden="true"></i>
    <span aria-hidden="true"></span>
  </SC_Loader>
</template>
