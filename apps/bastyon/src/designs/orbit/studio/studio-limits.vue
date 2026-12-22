<script setup lang="ts">
import { onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitLoader from '../loader/orbit-loader.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Panel } from './panel.styled'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { isTauri } from '@/helpers/common/runtime-environment'
import { UPLOAD_QUOTA_TIERS } from '@/services/peertube/peertube-upload-limits'
import { MAX_VIDEO_SIZE_BYTES } from '@/services/peertube/peertube-validation'
import { formatQuota, formatSize } from '@/features/media/studio-format'
import { useUploadLimits } from '@/features/media/studio/use-upload-limits'
import { useVideoServerToken } from '@/features/media/studio/video-server-token'
const emit = defineEmits<{ (e: 'close'): void }>()

const { t } = useI18n()

const authStore = useAuthStore()
const signedIn = authStore.isUserAuthenticated
const desktop = isTauri()
const limits = useUploadLimits({ deps: { token: signedIn ? useVideoServerToken() : null } })

onMounted(() => void limits.load())
</script>
<template>
  <OrbitDialog
    :open="true"
    :title="t('mediaStudio.limits.title')"
    placement="editor"
    @update:open="emit('close')"
  >
    <SC_Panel data-testid="upload-limits">
      <section>
        <h3>{{ t('mediaStudio.limits.today') }}</h3>
        <small v-if="!signedIn">{{ t('mediaStudio.limits.signIn') }}</small>
        <OrbitLoader v-else-if="limits.loading.value && !limits.quota.value" />
        <template v-else-if="limits.quota.value">
          <strong v-if="limits.unlimited.value">
            {{ t('mediaStudio.limits.unlimited') }}
          </strong>
          <template v-else>
            <strong>
              {{
                t('mediaStudio.limits.left', {
                  left: formatQuota(limits.remaining.value),
                  total: formatQuota(limits.quota.value.daily),
                })
              }}
            </strong>
            <progress
              :value="limits.usedPercent.value"
              max="100"
              :aria-label="t('mediaStudio.limits.today')"
            />
          </template>
          <small>{{ t('mediaStudio.limits.window') }}</small>
        </template>
        <small v-else-if="limits.quotaFailed.value" class="error" role="alert">
          {{ t('mediaStudio.limits.failed') }}
          <OrbitButton variant="ghost" @click="limits.load">
            {{ t('mediaStudio.limits.retry') }}
          </OrbitButton>
        </small>
      </section>

      <section>
        <h3>{{ t('mediaStudio.limits.tiersTitle') }}</h3>
        <ol>
          <li
            v-for="tier in UPLOAD_QUOTA_TIERS"
            :key="tier.id"
            :class="{ current: tier.id === limits.tier.value }"
          >
            <b>{{ formatQuota(tier.bytes) }}</b>
            <span>{{ t(`mediaStudio.limits.tier.${tier.id}`) }}</span>
            <em v-if="tier.id === limits.tier.value">
              {{ t('mediaStudio.limits.yours') }}
            </em>
          </li>
        </ol>
        <small>{{ t('mediaStudio.limits.tiersNote') }}</small>
      </section>

      <section>
        <h3>{{ t('mediaStudio.limits.filesTitle') }}</h3>
        <ul>
          <li>{{ t('mediaStudio.limits.maxSize', { max: formatSize(MAX_VIDEO_SIZE_BYTES) }) }}</li>
          <li>{{ t('mediaStudio.limits.videoFormats', { list: limits.videoFormats.value }) }}</li>
          <li>{{ t('mediaStudio.limits.audioFormats', { list: limits.audioFormats.value }) }}</li>
          <li v-if="limits.maxResolution.value">
            {{ t('mediaStudio.limits.quality', { resolution: limits.maxResolution.value }) }}
          </li>
          <li v-if="desktop">
            {{ t('mediaStudio.limits.compress', { option: t('videoStudio.compress') }) }}
          </li>
        </ul>
      </section>

      <footer>
        <span>{{ t('mediaStudio.limits.posts', { page: t('limits.title') }) }}</span>
        <RouterLink v-if="signedIn" :to="{ name: 'limits' }">
          {{ t('mediaStudio.limits.postsLink') }}
        </RouterLink>
      </footer>
      <small v-if="limits.host.value">
        {{ t('mediaStudio.limits.server', { host: limits.host.value }) }}
      </small>
    </SC_Panel>
  </OrbitDialog>
</template>
