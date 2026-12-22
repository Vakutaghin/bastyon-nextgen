<template>
  <SC_Card :data-app-name="name" type="button" @click="emit('open', id)">
    <!-- Звёздочка-фавоит. Click-stopPropagation чтобы не сработал open карточки. -->
    <SC_FavoriteBtn
      v-if="!builtIn"
      type="button"
      :class="{ active: isFav }"
      :title="isFav ? t('miniapps.removeFromFavorites') : t('miniapps.addToFavorites')"
      @click.stop="emit('toggleFavorite')"
    >
      <StarFilled v-if="isFav" />
      <StarOutlined v-else />
    </SC_FavoriteBtn>

    <!-- Удаление сайдлоад-приложения (S51): установить было можно, удалить — нет. -->
    <SC_DeleteBtn
      v-if="canDelete && !builtIn"
      type="button"
      :title="t('miniapps.deleteApp')"
      @click.stop="emit('remove')"
    >
      <DeleteOutlined />
    </SC_DeleteBtn>

    <SC_IconWrap>
      <SC_Icon v-if="!broken && icon" :src="icon" :alt="name" @error="broken = true" />
      <SC_IconFallback v-else>
        {{ initials }}
      </SC_IconFallback>
    </SC_IconWrap>
    <SC_Name>{{ name }}</SC_Name>
    <SC_Description v-if="description">{{ description }}</SC_Description>
    <SC_BuiltIn v-if="builtIn"
      >{{ t('miniapps.builtIn') }} <strong>{{ t('miniapps.openApp') }}</strong></SC_BuiltIn
    >
  </SC_Card>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { StarOutlined, StarFilled, DeleteOutlined } from '@/components/icons'
import {
  SC_Card,
  SC_IconWrap,
  SC_Icon,
  SC_IconFallback,
  SC_BuiltIn,
  SC_Name,
  SC_Description,
  SC_FavoriteBtn,
  SC_DeleteBtn,
} from './mini-apps-grid.styled'

const props = defineProps<{
  id: string
  name: string
  /** Одна-две строки о том, что это за приложение. */
  description?: string
  icon: string
  builtIn?: boolean
  isFav?: boolean
  /** Показать кнопку удаления — только у сайдлоад-приложений (S51). */
  canDelete?: boolean
}>()

const emit = defineEmits<{
  open: [id: string]
  toggleFavorite: []
  remove: []
}>()

const { t } = useI18n()
const broken = ref(false)

watch(
  () => props.icon,
  () => {
    broken.value = false
  }
)

const initials = computed(() =>
  props.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
)
</script>
