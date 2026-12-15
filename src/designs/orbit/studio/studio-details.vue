<script setup lang="ts">
import { defineAsyncComponent, shallowRef } from 'vue'
import { Trash2, Play, PencilLine, ChartColumn } from '@lucide/vue'
import type { DialogOptions } from '@/services/dialog-types'
import { formatCount, formatStudioDateTime } from '@/features/media/studio-format'
import { formatDuration } from '@/services/video-uploader/utils/video-formatter'
import {
  useDetailsPanel,
  type DetailsProps,
  type DetailsEvents,
} from '@/features/media/studio/use-details-panel'
import OrbitField from '../controls/orbit-field.vue'
import Confirmation from '../actions/confirmation.vue'
import CoverPicker from '../composer/cover-picker.vue'
import OrbitButton from '../controls/orbit-button.vue'
import OrbitLoader from '../loader/orbit-loader.vue'
import OrbitDialog from '../overlays/orbit-dialog.vue'
import { SC_Panel } from './panel.styled'

const StudioStats = defineAsyncComponent(() => import('./studio-stats.vue'))
const props = defineProps<DetailsProps>()
const emit = defineEmits<DetailsEvents>()
const question = shallowRef<DialogOptions>()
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
} = useDetailsPanel(props, emit, (options) => (question.value = options))
const { status, form, saving, nameError, descriptionError, dirty, canSave, limits } = details
</script>
<template>
  <OrbitDialog :open="true" placement="reader" :title="video.name" @update:open="requestClose">
    <SC_Panel>
      <div class="segments" role="group" :aria-label="t('mediaStudio.detailsTitle')">
        <OrbitButton
          :variant="tab === 'details' ? 'primary' : 'ghost'"
          :aria-pressed="tab === 'details'"
          @click="tab = 'details'"
          ><PencilLine :size="17" />{{ t('mediaStudio.tabDetails') }}</OrbitButton
        >
        <OrbitButton
          :variant="tab === 'stats' ? 'primary' : 'ghost'"
          :aria-pressed="tab === 'stats'"
          @click="tab = 'stats'"
          ><ChartColumn :size="17" />{{ t('mediaStudio.tabStats') }}</OrbitButton
        >
      </div>
      <div v-show="tab === 'details'">
        <OrbitLoader v-if="status === 'loading'" />
        <div v-else-if="status === 'gone'" role="alert">{{ t('mediaStudio.gone') }}</div>
        <div v-else-if="status === 'error'" role="alert">
          {{ t('mediaStudio.loadFailed')
          }}<OrbitButton variant="soft" @click="details.load()">{{
            t('mediaStudio.retry')
          }}</OrbitButton>
        </div>
        <div v-else class="columns">
          <form @submit.prevent="save">
            <OrbitField
              v-model="form.name"
              :label="t('mediaStudio.nameLabel')"
              :maxlength="limits.nameMax"
              :disabled="saving"
              :error="nameError ? t('mediaStudio.nameShort', { min: limits.nameMin }) : undefined"
            >
              <template #suffix
                ><small>{{ form.name.length }}/{{ limits.nameMax }}</small></template
              ></OrbitField
            >
            <label
              >{{ t('mediaStudio.descriptionLabel')
              }}<textarea
                v-model="form.description"
                rows="4"
                :maxlength="limits.descriptionMax"
                :disabled="saving"
                :aria-label="t('mediaStudio.descriptionLabel')"
                :aria-invalid="!!descriptionError"
              />
            </label>
            <small v-if="descriptionError" role="alert">{{
              t('mediaStudio.descriptionShort', { min: limits.descriptionMin })
            }}</small>
            <small
              >{{ form.description.length }}/{{ limits.descriptionMax }} -
              {{ t('mediaStudio.descriptionHint') }}</small
            >
            <CoverPicker
              :media="coverMedia"
              :cover="details.cover"
              mode="edit"
              :aspect="details.details.value?.aspectRatio ?? null"
              :no-frames-text="coverNoFrames"
              :disabled="saving"
              @pick="details.pickCover"
            />
            <footer>
              <small v-if="dirty" role="status">{{ t('mediaStudio.unsaved') }}</small>
              <OrbitButton variant="ghost" :disabled="!dirty || saving" @click="details.reset()">{{
                t('mediaStudio.reset')
              }}</OrbitButton>
              <OrbitButton type="submit" :busy="saving" :disabled="!canSave">{{
                t('mediaStudio.save')
              }}</OrbitButton>
            </footer>
          </form>
          <aside>
            <!-- Пока ролик обрабатывается, файлов на сервере нет — играть нечего. -->
            <OrbitButton v-if="!facts.processing" variant="soft" @click="emit('play')">
              <Play :size="18" />
              {{ t(facts.audio ? 'mediaStudio.listen' : 'mediaStudio.watch') }}
            </OrbitButton>
            <dl>
              <div>
                <dt>{{ t('mediaStudio.facts.type') }}</dt>
                <dd>
                  {{
                    facts.audio
                      ? t('mediaStudio.facts.typeAudio')
                      : t('mediaStudio.facts.typeVideo')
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
            </dl>

            <section>
              <h3>{{ t('mediaStudio.postsTitle') }}</h3>
              <ul v-if="video.posts.length">
                <li v-for="post in video.posts" :key="post.txid">
                  <button type="button" @click="emit('open-post', post.txid)">
                    <span>{{ post.caption || t('mediaStudio.untitledPost') }}</span>
                    <small>{{ formatStudioDateTime(post.time) }}</small>
                  </button>
                </li>
              </ul>
              <small v-else-if="publishing">{{ t('mediaStudio.publishingNote') }}</small>
              <small v-else>{{ t('mediaStudio.notInPost') }}</small>
              <OrbitButton variant="soft" @click="emit('create-post')">{{
                t('videoStudio.createPost')
              }}</OrbitButton>
            </section>

            <div>
              <OrbitButton variant="ghost" class="remove" @click="emit('remove')">
                <Trash2 :size="18" />
                {{ t('mediaStudio.deleteVideo') }}
              </OrbitButton>
            </div>
          </aside>
        </div>
      </div>
      <StudioStats
        v-if="statsOpened"
        v-show="tab === 'stats'"
        :video="video"
        :views="facts.views"
        :active="tab === 'stats'"
        :deps="{ token: tokenFor }"
      />
    </SC_Panel>
  </OrbitDialog>
  <Confirmation v-if="question" :question="question" @close="question = undefined" />
</template>
