<script setup lang="ts">
import { useTemplateRef, toRef } from 'vue'
import { useAudioVisualizer } from '@/features/media/player/composables/use-audio-visualizer'
const props = defineProps<{ video: HTMLVideoElement | null; playing: boolean }>()
const container = useTemplateRef<HTMLElement>('wave')
useAudioVisualizer(container, toRef(props, 'video'), toRef(props, 'playing'), 0x87b0ff)
</script>
<template><div ref="wave" class="wave" aria-hidden="true" /></template>
