<template>
  <SC_AttachmentRoot :ref="setRootRef">
    <SC_AttachButton
      type="button"
      :title="title"
      :aria-label="title"
      :aria-expanded="menuOpen"
      @click="toggleMenu"
    >
      <PaperClipOutlined />
    </SC_AttachButton>

    <SC_Menu v-if="menuOpen" v-anchored="{ placement: 'topLeft', offset: 6 }">
      <SC_MenuItem type="button" @click="pickImage">
        <span aria-hidden="true">🖼️</span> {{ t(canVideo ? 'messenger.media' : 'messenger.photo') }}
      </SC_MenuItem>
      <SC_MenuItem type="button" @click="pickFile">
        <span aria-hidden="true">📄</span> {{ t('messenger.file') }}
      </SC_MenuItem>
      <SC_MenuItem v-if="canSendIpfs" type="button" @click="pickIpfs">
        <span aria-hidden="true">🌐</span> {{ t('messenger.ipfsFile') }}
      </SC_MenuItem>
      <SC_MenuItem v-if="canShareMesh" type="button" @click="pickMesh">
        <span aria-hidden="true">📡</span> {{ t('mesh.share.menu') }}
      </SC_MenuItem>
      <SC_MenuItem v-if="canSendPkoin" type="button" @click="pickPkoin">
        <span aria-hidden="true">💎</span> {{ t('messenger.sendPkoin') }}
      </SC_MenuItem>
    </SC_Menu>

    <SC_HiddenInput
      :ref="setImageInputRef"
      type="file"
      :accept="canVideo ? 'image/*,video/*' : 'image/*'"
      multiple
      @change="onImageFiles"
    />

    <SC_HiddenInput :ref="setFileInputRef" type="file" multiple @change="onFileFiles" />
  </SC_AttachmentRoot>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { PaperClipOutlined } from '@/components/icons'
import { vAnchored } from '@/components/ui-core/anchored'
import { useCloseOnBack } from '@/composables/use-back-button'
import { SC_AttachmentRoot, SC_AttachButton, SC_Menu, SC_MenuItem, SC_HiddenInput } from './styled'

const props = defineProps<{
  title?: string
  canVideo?: boolean
  canSendPkoin?: boolean
  /** Файл через IPFS — без лимита чата (только десктоп). */
  canSendIpfs?: boolean
  /** Свой адрес Reticulum — написать через mesh без интернета. */
  canShareMesh?: boolean
}>()

const emit = defineEmits<{
  (e: 'picking'): void
  /** `asFile` — выбрано через «Файл»: картинка уходит оригиналом, файлом, а не фото. */
  (e: 'pickFiles', files: File[], options?: { asFile: boolean }): void
  (e: 'pickPkoin'): void
  (e: 'pickIpfs'): void
  (e: 'pickMesh'): void
}>()

const { t } = useI18n()
const title = computed(() => props.title ?? t('messenger.attach'))

const menuOpen = ref(false)
const rootRef = ref<HTMLElement | null>(null)
const imageInputRef = ref<HTMLInputElement | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)

/**
 * styled-component ref возвращает Vue-инстанс, а не DOM. Берём $el — это
 * фактический HTMLElement. function-ref удобен для unwrap без watch().
 */
const unwrapEl = <T extends HTMLElement>(val: unknown): T | null => {
  if (!val) return null
  if (val instanceof HTMLElement) return val as T
  const maybe = (val as { $el?: unknown }).$el
  return maybe instanceof HTMLElement ? (maybe as T) : null
}

const setRootRef = (el: unknown) => {
  rootRef.value = unwrapEl<HTMLElement>(el)
}
const setImageInputRef = (el: unknown) => {
  imageInputRef.value = unwrapEl<HTMLInputElement>(el)
}
const setFileInputRef = (el: unknown) => {
  fileInputRef.value = unwrapEl<HTMLInputElement>(el)
}

const toggleMenu = () => {
  menuOpen.value = !menuOpen.value
}

const closeMenu = () => {
  menuOpen.value = false
}

const pickImage = () => {
  closeMenu()
  emit('picking')
  imageInputRef.value?.click()
}

const pickFile = () => {
  closeMenu()
  emit('picking')
  fileInputRef.value?.click()
}

const pickPkoin = () => {
  closeMenu()
  emit('pickPkoin')
}

const pickIpfs = () => {
  closeMenu()
  emit('pickIpfs')
}

const pickMesh = () => {
  closeMenu()
  emit('pickMesh')
}

const collectAndEmit = (input: HTMLInputElement, asFile: boolean) => {
  const files = input.files ? Array.from(input.files) : []
  if (files.length > 0) emit('pickFiles', files, { asFile })
  input.value = ''
}

const onImageFiles = (event: Event) => collectAndEmit(event.target as HTMLInputElement, false)
const onFileFiles = (event: Event) => collectAndEmit(event.target as HTMLInputElement, true)

const onClickOutside = (e: MouseEvent) => {
  if (!menuOpen.value) return
  const target = e.target as Node
  if (rootRef.value && !rootRef.value.contains(target)) closeMenu()
}

// Esc закрывает меню, а не уходит из чата: слушаем раньше обработчика окна.
const onKeydown = (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || !menuOpen.value) return
  e.preventDefault()
  e.stopPropagation()
  closeMenu()
}

// «Назад» на Android — тоже меню, а не чат.
useCloseOnBack(menuOpen, closeMenu)

onMounted(() => {
  document.addEventListener('click', onClickOutside, true)
  window.addEventListener('keydown', onKeydown, true)
})

onUnmounted(() => {
  document.removeEventListener('click', onClickOutside, true)
  window.removeEventListener('keydown', onKeydown, true)
})
</script>
