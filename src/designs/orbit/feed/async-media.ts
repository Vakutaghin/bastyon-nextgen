import { defineAsyncComponent } from 'vue'
import { SC_PlayerPending } from './card.styled'

// Все карточки ждут один импорт. При параллельных import() одного модуля
// WebKit может вернуть его до инициализации экспорта default.
export const OrbitAlbum = defineAsyncComponent(() => import('../mini-player/orbit-album.vue'))
export const AudioMenu = defineAsyncComponent(() => import('../mini-player/audio-menu.vue'))
// Резервируем место сразу, чтобы при загрузке модуля не сдвигались кнопки под видео.
export const OrbitPlayer = defineAsyncComponent({
  loader: () => import('../player/orbit-player.vue'),
  loadingComponent: SC_PlayerPending,
  delay: 0,
})
