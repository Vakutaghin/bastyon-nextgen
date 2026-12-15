<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Models } from './media.styled'
import { useI18n } from 'vue-i18n'
import { useVoiceModel } from '@/composables/use-voice-model'
import { formatFileSize } from '@/services/video-uploader/utils/video-formatter'
import { DEFAULT_VOICE_MODEL, voiceErrorDetails, voiceErrorText } from '@/stores/voice-input-store'
const { t } = useI18n()
const {
  store,
  choice,
  models,
  choiceSize,
  viaTor,
  modelName,
  modelHint,
  onDownload,
  onRetry,
  onClose,
} = useVoiceModel()
</script>
<template>
  <OrbitDialog :open="store.modalOpen" :title="t('voiceInput.modal.title')" @update:open="onClose">
    <SC_Models>
      <template v-if="store.modalPhase === 'consent'">
        <p>{{ t('voiceInput.modal.lead') }}</p>
        <small>{{ t('voiceInput.modal.download') }}</small>

        <div role="radiogroup" :aria-label="t('voiceInput.settings.model')">
          <label v-for="m in models" :key="m.id" :class="{ selected: choice === m.id }">
            <input
              type="radio"
              name="voice-model"
              :value="m.id"
              :checked="choice === m.id"
              @change="choice = m.id"
            />
            <span>
              {{ t(`voiceInput.models.${m.id}`) }}
              <b v-if="m.id === DEFAULT_VOICE_MODEL">
                {{ t('voiceInput.modal.recommended') }}
              </b>
            </span>
            <strong>{{ formatFileSize(m.size) }}</strong>
            <small>{{ modelHint(m.id) }}</small>
          </label>
        </div>
        <small>{{ t('voiceInput.models.speedNote') }}</small>

        <small>{{ t('voiceInput.modal.commands') }}</small>
        <small v-if="viaTor">{{ t('voiceInput.modal.viaTor') }}</small>

        <footer>
          <OrbitButton variant="soft" type="button" @click="onClose">
            {{ t('voiceInput.modal.cancel') }}
          </OrbitButton>
          <OrbitButton type="button" @click="onDownload">
            {{ t('voiceInput.modal.downloadButton', { size: formatFileSize(choiceSize) }) }}
          </OrbitButton>
        </footer>
      </template>

      <template v-else-if="store.modalPhase === 'progress'">
        <p>
          {{ t('voiceInput.modal.downloading', { name: modelName(store.install?.model) }) }}
        </p>
        <progress :value="store.installPercent" max="100" />
        <small>
          {{
            t('voiceInput.modal.progress', {
              received: formatFileSize(store.install?.received ?? 0),
              total: formatFileSize(store.install?.total ?? 0),
            })
          }}
        </small>
        <footer>
          <OrbitButton variant="soft" type="button" @click="store.cancelInstall()">
            {{ t('voiceInput.modal.cancelDownload') }}
          </OrbitButton>
          <OrbitButton type="button" @click="onClose">
            {{ t('voiceInput.modal.hide') }}
          </OrbitButton>
        </footer>
      </template>

      <template v-else-if="store.modalPhase === 'error'">
        <p>{{ voiceErrorText(store.modalError) }}</p>
        <small v-if="voiceErrorDetails(store.modalError)">
          {{ voiceErrorDetails(store.modalError) }}
        </small>
        <footer>
          <OrbitButton variant="soft" type="button" @click="onClose">
            {{ t('voiceInput.modal.close') }}
          </OrbitButton>
          <OrbitButton type="button" @click="onRetry">
            {{ t('voiceInput.modal.retry') }}
          </OrbitButton>
        </footer>
      </template>

      <template v-else>
        <p>{{ voiceErrorText('unsupported_cpu') }}</p>
        <footer>
          <OrbitButton type="button" @click="onClose">
            {{ t('voiceInput.modal.ok') }}
          </OrbitButton>
        </footer>
      </template>
    </SC_Models></OrbitDialog
  >
</template>
