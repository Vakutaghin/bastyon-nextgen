// Витрина разработки. Не запускает ноду, кошелек, Matrix или сервисы приложения.
import { createApp } from 'vue'
import '@fontsource-variable/geist'
import { i18n, initI18n } from '@/i18n'
import { installPopupClickShield } from '@/helpers/common/popup-click-shield'
import './theme.css'
import Preview from './preview.vue'

await initI18n()
installPopupClickShield()
createApp(Preview).provide('theme', {}).use(i18n).mount('#app')
