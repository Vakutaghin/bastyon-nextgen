<script setup lang="ts">
import OrbitButton from '../controls/orbit-button.vue'
import { useQuestion } from './use-question'

import ModuleInfo from './module-info.vue'
import HelpLink from '../help/topic-link.vue'
import { useVoiceInputSection } from '@/features/settings/use-voice-input-section'
const {
  t,
  store,
  PUNCTUATION_MODES,
  models,
  statusLabel,
  commands,
  modelHint,
  onInstall,
  onRemove,
  formatFileSize,
  voiceErrorText,
} = useVoiceInputSection(useQuestion())
</script>

<template>
  <section class="card" v-if="store.available">
    <div class="bar">
      <h3>{{ t('voiceInput.settings.title') }} <HelpLink topic="voice-input" /></h3>
      <small>{{ statusLabel }}</small>
    </div>
    <p>{{ t('voiceInput.settings.description') }}</p>
    <ModuleInfo module="voice" />

    <p v-if="store.status && !store.status.supported">
      {{ voiceErrorText('unsupported_cpu') }}
    </p>

    <div v-else role="radiogroup" :aria-label="t('voiceInput.settings.model')">
      <div
        class="row"
        v-for="m in models"
        :key="m.id"
        :class="{ selected: m.installed && store.activeModel === m.id }"
      >
        <input
          type="radio"
          name="voice-model-settings"
          :value="m.id"
          :checked="m.installed && store.activeModel === m.id"
          :disabled="!m.installed"
          :aria-label="t(`voiceInput.models.${m.id}`)"
          @change="store.setModel(m.id)"
        />
        <div class="info">
          <strong>
            {{ t(`voiceInput.models.${m.id}`) }}
            <small>
              {{ formatFileSize(m.size) }}
              <template v-if="m.installed">· {{ t('voiceInput.settings.installed') }}</template>
            </small>
          </strong>
          <p>{{ modelHint(m.id) }}</p>
        </div>
        <div class="options">
          <template v-if="store.install?.model === m.id">
            <span>{{ store.installPercent }}%</span>
            <OrbitButton @click="store.cancelInstall()">
              {{ t('voiceInput.modal.cancel') }}
            </OrbitButton>
          </template>
          <template v-else-if="m.installed">
            <OrbitButton
              v-if="m.upgradable"
              variant="primary"
              :disabled="!!store.install"
              :title="t('voiceInput.settings.upgradeHint')"
              @click="onInstall(m.id)"
            >
              {{ t('voiceInput.settings.upgrade') }}
            </OrbitButton>
            <OrbitButton variant="danger" @click="onRemove(m.id)">
              {{ t('voiceInput.settings.remove') }}
            </OrbitButton>
          </template>
          <OrbitButton v-else :disabled="!!store.install" @click="onInstall(m.id)">
            {{ t('voiceInput.settings.download') }}
          </OrbitButton>
        </div>
      </div>
    </div>
    <p v-if="store.status?.supported !== false">
      {{ t('voiceInput.models.speedNote') }}
    </p>

    <div
      v-if="store.status?.supported !== false"
      role="radiogroup"
      :aria-label="t('voiceInput.settings.punctuation')"
      data-testid="voice-punctuation"
    >
      <h3>
        {{ t('voiceInput.settings.punctuation') }} <HelpLink topic="voice-input#punctuation" />
      </h3>
      <label
        class="row"
        v-for="mode in PUNCTUATION_MODES"
        :key="mode"
        :class="{ selected: store.punctuation === mode }"
        :data-testid="`voice-punctuation-${mode}`"
      >
        <input
          type="radio"
          name="voice-punctuation"
          :value="mode"
          :checked="store.punctuation === mode"
          @change="store.setPunctuation(mode)"
        />
        <div class="info">
          <strong>{{ t(`voiceInput.settings.punctuation_${mode}`) }}</strong>
          <p>{{ t(`voiceInput.settings.punctuation_${mode}Hint`) }}</p>
        </div>
      </label>
    </div>

    <details v-if="commands.length">
      <summary>{{ t('voiceInput.settings.commandsTitle') }}</summary>
      <dl>
        <template v-for="c in commands" :key="c.say">
          <dt>{{ c.say }}</dt>
          <dd>{{ c.put }}</dd>
        </template>
      </dl>
    </details>
  </section>
</template>
