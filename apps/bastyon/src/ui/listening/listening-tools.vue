<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { BookOpen, BookmarkPlus, Moon, Trash2, RotateCcw, RotateCw } from '@lucide/vue'
import { clock } from '@/services/media/listening'
import { playbackRate, PLAYBACK_RATES, setPlaybackRate } from '@/services/media/playback-rate'
import { useListening, type ListeningProps } from './use-listening'
import ListeningDialog from './listening-dialog.vue'
import { SC_Tools } from './styled'
const props = defineProps<ListeningProps>()
const emit = defineEmits<{ seek: [seconds: number]; part: [index: number] }>()
const { t } = useI18n()
const {
  open,
  input,
  invalid,
  name,
  markAt,
  failed,
  list,
  resume,
  time,
  chapters: sections,
  current,
  show,
  go,
  jump,
  startMark,
  edit,
} = useListening(props, (seconds) => emit('seek', seconds))
function choosePart(index: number) {
  open.value = false
  emit('part', index)
}
defineExpose({ show })
</script>
<template>
  <SC_Tools :class="{ mini, voice: !!messageTime }" @click.stop>
    <button
      v-if="messageTime"
      type="button"
      data-testid="audio-time"
      :aria-label="t('listening.jump') + ' ' + messageTime"
      @click="show"
    >
      {{ messageTime }}
    </button>
    <template v-else>
      <button
        type="button"
        data-testid="listening-open"
        :aria-label="t('listening.title')"
        :title="t('listening.title')"
        @click="show"
      >
        <Moon v-if="timer?.active.value" :size="18" /><BookOpen v-else :size="18" />
        <template v-if="!mini">{{ t('listening.title') }}</template>
      </button>
      <button v-if="!mini && !playing && resume" type="button" @click="go(resume)">
        {{ t('listening.resume', { time: clock(resume) }) }}
      </button>
    </template>
  </SC_Tools>
  <ListeningDialog
    v-if="open"
    :title="t(messageTime ? 'listening.jump' : 'listening.title')"
    @close="open = false"
  >
    <div class="row transport">
      <button type="button" @click="go(time - 15)"><RotateCcw :size="16" /> -15</button>
      <strong
        >{{ clock(time) }}<template v-if="duration"> / {{ clock(duration) }}</template></strong
      >
      <button type="button" :disabled="!!duration && time + 30 >= duration" @click="go(time + 30)">
        +30 <RotateCw :size="16" />
      </button>
    </div>
    <form class="row" @submit.prevent="jump">
      <input
        v-model="input"
        placeholder="00:00:00"
        :aria-invalid="invalid"
        :aria-label="t('listening.jump')"
        @input="invalid = false"
        @focus="($event.target as HTMLInputElement).select()"
      />
      <button class="primary" type="submit">{{ t('listening.jump') }}</button>
    </form>
    <div v-if="invalid" role="alert">{{ t('listening.invalid') }}</div>
    <template v-if="!messageTime">
      <button v-if="resume" type="button" @click="go(resume)">
        {{ t('listening.resume', { time: clock(resume) }) }}
      </button>
      <template v-if="sections.length">
        <h3>{{ t('listening.chapters') }}</h3>
        <div class="entries">
          <button
            v-for="(chapter, index) in sections"
            :key="chapter.start"
            type="button"
            :aria-current="index === current ? 'true' : undefined"
            @click="go(chapter.start)"
          >
            <time>{{ clock(chapter.start) }}</time
            >{{ chapter.label }}
          </button>
        </div>
      </template>
      <template v-if="parts && parts.length > 1">
        <h3>{{ t('listening.chapters') }}</h3>
        <div class="entries">
          <button
            v-for="part in parts"
            :key="part.index"
            type="button"
            :aria-current="part.id === id ? 'true' : undefined"
            @click="choosePart(part.index)"
          >
            <time v-if="part.duration">{{ clock(part.duration) }}</time
            >{{ part.title }}
          </button>
        </div>
      </template>
      <template v-if="id">
        <h3>{{ t('listening.bookmarks') }}</h3>
        <button v-if="markAt === null" type="button" @click="startMark">
          <BookmarkPlus :size="17" />{{ t('listening.add') }} {{ clock(time) }}
        </button>
        <form v-else class="row" @submit.prevent="edit(markAt, name)">
          <time>{{ clock(markAt) }}</time>
          <input
            v-model="name"
            maxlength="120"
            :aria-label="t('listening.name')"
            :placeholder="t('listening.name')"
          />
          <button class="primary" type="submit">{{ t('comments.save') }}</button>
        </form>
        <div v-if="failed" role="alert">{{ t('listening.failed') }}</div>
        <div v-if="list.length" class="entries">
          <div v-for="mark in list" :key="mark.time" class="row">
            <button type="button" @click="go(mark.time)">
              <time>{{ clock(mark.time) }}</time
              >{{ mark.name }}
            </button>
            <button
              type="button"
              :aria-label="t('comments.delete') + ' ' + clock(mark.time)"
              @click="edit(mark.time, null)"
            >
              <Trash2 :size="16" />
            </button>
          </div>
        </div>
      </template>
      <template v-if="timer">
        <h3>
          {{ t('listening.sleep') }}
          <time v-if="timer.deadline.value">{{
            new Date(timer.deadline.value).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })
          }}</time>
        </h3>
        <div class="choices">
          <button v-for="n in [15, 30, 45, 60]" :key="n" type="button" @click="timer.set(n)">
            {{ t('listening.minutes', { n }) }}
          </button>
          <button
            type="button"
            :aria-pressed="timer.boundary.value !== null"
            @click="timer.set('chapter', time)"
          >
            {{ t('listening.end') }}
          </button>
          <button v-if="timer.active.value" type="button" @click="timer.cancel">
            {{ t('common.cancel') }}
          </button>
        </div>
      </template>
      <h3>{{ t('listening.rate') }}</h3>
      <div class="choices rates">
        <button
          v-for="rate in PLAYBACK_RATES"
          :key="rate"
          type="button"
          :aria-pressed="rate === playbackRate"
          @click="setPlaybackRate(rate)"
        >
          {{ rate }}x
        </button>
      </div>
    </template>
  </ListeningDialog>
</template>
