<template>
  <!-- Окно ролика, как «Сведения» и «Аналитика» в творческой студии YouTube:
       слева — то, что можно поменять на видеосервере (название, описание,
       обложка), справа — что о ролике известно и в каких он постах. -->
  <Modal
    :open="true"
    :footer="null"
    :width="980"
    wrap-class="video-details-modal"
    @cancel="requestClose"
  >
    <template #title>
      <SC_ModalTitle :title="video.name">{{ video.name }}</SC_ModalTitle>
    </template>

    <SC_Tabs role="tablist" :aria-label="t('mediaStudio.detailsTitle')">
      <SC_Tab
        v-for="item in tabs"
        :id="`video-details-tab-${item.key}`"
        :key="item.key"
        type="button"
        role="tab"
        :class="{ active: tab === item.key }"
        :aria-selected="tab === item.key"
        :aria-controls="`video-details-panel-${item.key}`"
        @click="tab = item.key"
      >
        <component :is="item.icon" />
        {{ item.label }}
      </SC_Tab>
    </SC_Tabs>

    <SC_Panel
      v-show="tab === 'details'"
      id="video-details-panel-details"
      role="tabpanel"
      aria-labelledby="video-details-tab-details"
    >
      <Spin v-if="details.status.value === 'loading'" />
      <SC_PanelNote v-else-if="details.status.value === 'gone'" role="alert">
        {{ t('mediaStudio.gone') }}
      </SC_PanelNote>
      <SC_PanelNote v-else-if="details.status.value === 'error'" class="error" role="alert">
        {{ t('mediaStudio.loadFailed') }}
        <Button size="small" @click="details.load()">{{ t('mediaStudio.retry') }}</Button>
      </SC_PanelNote>

      <SC_DetailsGrid v-else>
        <SC_Form @submit.prevent="save">
          <SC_Field>
            <label for="video-details-name">{{ t('mediaStudio.nameLabel') }}</label>
            <Input
              id="video-details-name"
              v-model:value="details.form.name"
              :maxlength="details.limits.nameMax"
              show-count
              :disabled="details.saving.value"
              :status="details.nameError.value ? 'error' : undefined"
            />
            <SC_FieldError v-if="details.nameError.value" role="alert">
              {{ t('mediaStudio.nameShort', { min: details.limits.nameMin }) }}
            </SC_FieldError>
          </SC_Field>

          <SC_Field>
            <label for="video-details-description">{{ t('mediaStudio.descriptionLabel') }}</label>
            <TextArea
              id="video-details-description"
              v-model:value="details.form.description"
              :maxlength="details.limits.descriptionMax"
              :auto-size="{ minRows: 4, maxRows: 12 }"
              show-count
              :disabled="details.saving.value"
              :status="details.descriptionError.value ? 'error' : undefined"
            />
            <SC_FieldError v-if="details.descriptionError.value" role="alert">
              {{ t('mediaStudio.descriptionShort', { min: details.limits.descriptionMin }) }}
            </SC_FieldError>
            <SC_FieldHint>{{ t('mediaStudio.descriptionHint') }}</SC_FieldHint>
          </SC_Field>

          <VideoCoverPicker
            :key="video.pointer"
            :media="coverMedia"
            :cover="details.cover"
            mode="edit"
            :aspect="details.details.value?.aspectRatio ?? null"
            :no-frames-text="coverNoFrames"
            :disabled="details.saving.value"
            @pick="(image, source, time) => details.pickCover(image, source, time)"
          />

          <SC_FormFooter>
            <SC_Unsaved v-if="details.dirty.value" role="status">
              {{ t('mediaStudio.unsaved') }}
            </SC_Unsaved>
            <Button
              :disabled="!details.dirty.value || details.saving.value"
              @click="details.reset()"
            >
              {{ t('mediaStudio.reset') }}
            </Button>
            <Button
              type="primary"
              html-type="submit"
              :loading="details.saving.value"
              :disabled="!details.canSave.value"
            >
              {{ t('mediaStudio.save') }}
            </Button>
          </SC_FormFooter>
        </SC_Form>

        <SC_Aside>
          <!-- Пока ролик обрабатывается, файлов на сервере нет — играть нечего. -->
          <Button v-if="!facts.processing" type="primary" block @click="emit('play')">
            <template #icon><PlayCircleOutlined /></template>
            {{ t(facts.audio ? 'mediaStudio.listen' : 'mediaStudio.watch') }}
          </Button>
          <SC_Facts>
            <div>
              <dt>{{ t('mediaStudio.facts.type') }}</dt>
              <dd>
                {{
                  facts.audio ? t('mediaStudio.facts.typeAudio') : t('mediaStudio.facts.typeVideo')
                }}
              </dd>
            </div>
            <div>
              <dt>{{ t('mediaStudio.facts.state') }}</dt>
              <dd>
                {{
                  facts.processing
                    ? t('mediaStudio.facts.stateProcessing')
                    : t('mediaStudio.facts.stateReady')
                }}
              </dd>
            </div>
            <div v-if="facts.duration">
              <dt>{{ t('mediaStudio.facts.duration') }}</dt>
              <dd>{{ formatDuration(facts.duration) }}</dd>
            </div>
            <div v-if="facts.uploaded">
              <dt>{{ t('mediaStudio.facts.uploaded') }}</dt>
              <dd>{{ facts.uploaded }}</dd>
            </div>
            <div v-if="facts.quality">
              <dt>{{ t('mediaStudio.facts.quality') }}</dt>
              <dd>{{ facts.quality }}</dd>
            </div>
            <div v-if="facts.size">
              <dt>{{ t('mediaStudio.facts.size') }}</dt>
              <dd>{{ facts.size }}</dd>
            </div>
            <div v-if="facts.views !== null">
              <dt>{{ t('mediaStudio.facts.views') }}</dt>
              <dd>{{ formatCount(facts.views) }}</dd>
            </div>
            <div>
              <dt>{{ t('mediaStudio.facts.server') }}</dt>
              <dd>{{ video.host }}</dd>
            </div>
          </SC_Facts>

          <SC_AsideSection>
            <SC_AsideTitle>{{ t('mediaStudio.postsTitle') }}</SC_AsideTitle>
            <SC_Posts v-if="video.posts.length">
              <li v-for="post in video.posts" :key="post.txid">
                <button type="button" @click="emit('open-post', post.txid)">
                  <span>{{ post.caption || t('mediaStudio.untitledPost') }}</span>
                  <small>{{ formatStudioDateTime(post.time) }}</small>
                </button>
              </li>
            </SC_Posts>
            <SC_AsideText v-else-if="publishing">{{
              t('mediaStudio.publishingNote')
            }}</SC_AsideText>
            <SC_AsideText v-else>{{ t('mediaStudio.notInPost') }}</SC_AsideText>
            <Button block @click="emit('create-post')">{{ t('videoStudio.createPost') }}</Button>
          </SC_AsideSection>

          <SC_Danger>
            <Button danger block @click="emit('remove')">
              <template #icon><DeleteOutlined /></template>
              {{ t('mediaStudio.deleteVideo') }}
            </Button>
          </SC_Danger>
        </SC_Aside>
      </SC_DetailsGrid>
    </SC_Panel>

    <SC_Panel
      v-if="statsOpened"
      v-show="tab === 'stats'"
      id="video-details-panel-stats"
      role="tabpanel"
      aria-labelledby="video-details-tab-stats"
    >
      <VideoStatsPanel
        :video="video"
        :views="facts.views"
        :active="tab === 'stats'"
        :deps="{ token: tokenFor }"
      />
    </SC_Panel>
  </Modal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Modal from '@/components/modal'
import Input from '@/components/input'
import TextArea from '@/components/textarea'
import Spin from '@/components/spin'
import Button from '@/components/button'
import { DeleteOutlined, EditOutlined, PlayCircleOutlined, StatsIcon } from '@/components/icons'
import VideoCoverPicker from '@/b-components/video-studio/video-cover-picker.vue'
import { formatDuration } from '@/services/video-uploader/utils/video-formatter'
import { formatCount, formatStudioDateTime } from '@/features/media/studio-format'
import VideoStatsPanel from './video-stats-panel.vue'
import {
  SC_Aside,
  SC_AsideSection,
  SC_AsideText,
  SC_AsideTitle,
  SC_Danger,
  SC_DetailsGrid,
  SC_Facts,
  SC_Field,
  SC_FieldError,
  SC_FieldHint,
  SC_Form,
  SC_FormFooter,
  SC_ModalTitle,
  SC_Panel,
  SC_PanelNote,
  SC_Posts,
  SC_Tab,
  SC_Tabs,
  SC_Unsaved,
} from './video-details-modal.styled'

import {
  useDetailsPanel,
  type DetailsProps,
  type DetailsEvents,
} from '@/features/media/studio/use-details-panel'
const props = defineProps<DetailsProps>()
const emit = defineEmits<DetailsEvents>()
const {
  t,
  tokenFor,
  tab,
  statsOpened,
  details,
  coverMedia,
  coverNoFrames,
  facts,
  save,
  requestClose,
} = useDetailsPanel(props, emit, (options) => Modal.confirm(options))
const tabs = computed(() => [
  { key: 'details' as const, label: t('mediaStudio.tabDetails'), icon: EditOutlined },
  { key: 'stats' as const, label: t('mediaStudio.tabStats'), icon: StatsIcon },
])
</script>
