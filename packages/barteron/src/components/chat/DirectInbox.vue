<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { chatLink } from '../../config/links'
import { useUiStore } from '../../stores/ui'
import { useSessionStore } from '../../stores/session'
import { useMarketI18n } from '../../i18n'
import ChatMedia from './ChatMedia.vue'
import { prepareMedia } from './prepare-media'
import UiIcon from '../../ui/UiIcon.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAvatar from '../../ui/UiAvatar.vue'

const ui = useUiStore()
const session = useSessionStore()
const router = useRouter()
const { t, locale } = useMarketI18n()
const sdk = session.sdk!
const inbox = sdk.inbox!
const owner = session.address
const rooms = ref<Awaited<ReturnType<typeof inbox.list>>>([])
const history = ref<Awaited<ReturnType<typeof inbox.history>>>()
const draft = ref('')
const picker = ref<HTMLInputElement>()
const attachment = ref<File>()
const preview = ref('')
function discard() {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = ''
  attachment.value = undefined
}
function choose() {
  const file = picker.value?.files?.[0]
  if (!file || !picker.value) return
  picker.value.value = ''
  discard()
  if (!/^(image|video)\//.test(file.type) || !file.size || file.size > 25 * 1024 * 1024) {
    error.value = t('chat.mediaLimit')
    return
  }
  error.value = ''
  attachment.value = file
  preview.value = URL.createObjectURL(file)
}
const error = ref('')
const sending = ref(false)
const loading = ref(false)
const area = ref<HTMLElement>()
const room = computed(() => ui.inbox)
const visible = computed({
  get: () => room.value !== null,
  set: (value) => {
    if (!value) ui.inbox = null
  },
})
let epoch = 0
let timer: ReturnType<typeof setTimeout>
const valid = (run: number) =>
  run === epoch && session.address === owner && session.sdk === sdk && visible.value
function problem(reason: unknown, fallback = 'chat.failed') {
  const code = reason instanceof Error ? reason.message : ''
  return t(
    code === 'chat_keys_changed'
      ? 'chat.changed'
      : code === 'recipient_keys_missing'
        ? 'chat.keys'
        : fallback
  )
}
async function refresh(older = false, quiet = false) {
  clearTimeout(timer)
  const run = ++epoch
  const id = room.value
  if (!quiet) loading.value = true
  error.value = ''
  try {
    if (id) {
      const result = await inbox.history(id, older)
      if (!valid(run)) return
      const box = area.value
      const height = box?.scrollHeight ?? 0
      const atEnd = !box || height - box.scrollTop - box.clientHeight < 80
      history.value = result
      await nextTick()
      if (valid(run) && area.value) {
        if (older) area.value.scrollTop += area.value.scrollHeight - height
        else if (atEnd) area.value.scrollTop = area.value.scrollHeight
      }
    } else {
      const list = await inbox.list()
      if (valid(run)) rooms.value = list
    }
  } catch (reason) {
    if (valid(run)) error.value = problem(reason)
  } finally {
    if (valid(run)) {
      loading.value = false
      if (!error.value) timer = setTimeout(() => void refresh(false, true), 2500)
    }
  }
}
async function enter(id: string, accept = false) {
  if (sending.value) return
  if (!accept) {
    ui.inbox = id
    return
  }
  clearTimeout(timer)
  const run = ++epoch
  sending.value = true
  try {
    await inbox.accept(id)
    if (!valid(run)) return
    if (id === room.value) void refresh()
    else ui.inbox = id
  } catch (reason) {
    if (valid(run)) error.value = problem(reason)
  } finally {
    sending.value = false
  }
}
async function send() {
  const id = room.value
  const text = draft.value.trim()
  const media = attachment.value
  if (!id || (!text && !media) || sending.value || loading.value) return
  clearTimeout(timer)
  const run = ++epoch
  sending.value = true
  try {
    if (media && inbox.sendMedia) {
      const prepared = await prepareMedia(media)
      if (!valid(run)) return
      await inbox.sendMedia(id, prepared)
      if (!valid(run)) return
      discard()
    } else {
      await sdk.chat.send({ roomid: id, content: { body: text } })
      if (!valid(run)) return
      draft.value = ''
    }
    if (area.value) area.value.scrollTop = area.value.scrollHeight
    void refresh(false, true)
  } catch (reason) {
    if (valid(run)) error.value = problem(reason, 'chat.sendFailed')
  } finally {
    sending.value = false
  }
}
watch(
  room,
  (id) => {
    discard()
    ++epoch
    clearTimeout(timer)
    draft.value = ''
    history.value = undefined
    if (id !== null) void refresh()
  },
  { immediate: true, flush: 'sync' }
)
onBeforeUnmount(() => {
  discard()
  epoch++
  clearTimeout(timer)
})
function time(at: number) {
  return new Date(at).toLocaleString(locale.value, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
function lines(text: string | null) {
  return (text ?? t('chat.unreadable')).split('\n').map((line) => {
    return { line, ...chatLink(line) }
  })
}
function follow(path: string) {
  ui.inbox = null
  void router.push(path)
}
</script>
<template>
  <UiDialog
    v-model:open="visible"
    :title="history?.name || t('chat.title')"
    :width="560"
    :closable="!sending"
  >
    <section class="inbox" data-testid="direct-inbox">
      <button v-if="room" type="button" class="action" :disabled="sending" @click="ui.inbox = ''">
        {{ t('chat.back') }}
      </button>
      <p v-if="error" role="alert">
        {{ error }}
        <button type="button" class="action" @click="refresh()">{{ t('chat.retry') }}</button>
      </p>
      <p v-if="loading" role="status">{{ t('chat.opening') }}</p>
      <div v-if="!room" class="scroll">
        <p v-if="!rooms.length && !loading && !error">{{ t('chat.empty') }}</p>
        <button
          v-for="row in rooms"
          :key="row.id"
          type="button"
          class="row"
          :disabled="sending"
          @click="enter(row.id, row.state === 'incoming')"
        >
          <UiAvatar :name="row.name || row.address" :seed="row.address" :size="40" />
          <span
            >{{ row.name || row.address
            }}<small>{{ row.state === 'incoming' ? t('chat.invite') : time(row.at) }}</small></span
          >
          <strong v-if="row.state === 'incoming'">{{ t('chat.accept') }}</strong>
          <strong v-else-if="row.unread">{{ row.unread }}</strong>
        </button>
      </div>
      <template v-else-if="history">
        <small>{{ history.address }}</small>
        <div ref="area" role="log" class="scroll">
          <button
            v-if="history.older"
            type="button"
            :disabled="loading || sending"
            class="action"
            @click="refresh(true)"
          >
            {{ t('chat.older') }}
          </button>
          <p v-if="!history.messages.length">{{ t('chat.first') }}</p>
          <div
            v-for="message in history.messages"
            :key="message.id"
            class="bubble"
            :class="{ mine: message.mine }"
          >
            <small v-if="message.sender">{{ message.sender }}</small>
            <ChatMedia
              v-if="message.media && inbox.readMedia"
              :room="room"
              :event="message.id"
              :kind="message.media"
            />
            <template v-else>
              <div v-for="({ line, label, path }, i) in lines(message.text)" :key="i">
                <button v-if="path" type="button" class="action" @click="follow(path)">
                  {{ t(label) }}
                </button>
                <template v-else>{{ line }}</template>
              </div>
            </template>
            <small>{{ time(message.at) }}</small>
          </div>
        </div>
        <UiButton
          v-if="history.state === 'departed'"
          :loading="sending"
          @click="enter(room, true)"
          >{{ t('chat.reinvite') }}</UiButton
        >
        <form v-else @submit.prevent="send">
          <input
            v-if="inbox.sendMedia"
            ref="picker"
            hidden
            type="file"
            accept="image/*,video/*"
            @change="choose"
          />
          <button
            v-if="inbox.sendMedia && !attachment"
            class="action"
            :aria-label="t('chat.media')"
            :title="t('chat.media')"
            :disabled="sending"
            type="button"
            @click="picker?.click()"
          >
            <UiIcon name="photo" :size="23" />
          </button>
          <div v-if="attachment" class="preview">
            <video
              v-if="attachment.type.startsWith('video/')"
              :src="preview"
              controls
              playsinline
            />
            <img v-else :src="preview" :alt="attachment.name" />
            <button type="button" :disabled="sending" class="action" @click="discard">
              {{ t('chat.cancel') }}
            </button>
          </div>
          <textarea
            v-else
            v-model="draft"
            :disabled="sending"
            rows="2"
            maxlength="4000"
            :placeholder="t('chat.placeholder')"
            :aria-label="t('chat.placeholder')"
            @keydown.enter.exact.prevent="send"
          ></textarea>
          <UiButton
            type="submit"
            :disabled="(!draft.trim() && !attachment) || loading"
            :loading="sending"
            >{{ t('chat.send') }}</UiButton
          >
        </form>
      </template>
    </section>
  </UiDialog>
</template>
<style scoped>
.preview {
  min-width: 0;
  flex: 1;
}
.preview img,
.preview video {
  width: 100%;
  max-height: 24vh;
  object-fit: contain;
}
.inbox {
  display: grid;
  gap: 12px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.scroll {
  min-height: 120px;
  max-height: 48vh;
  overflow: auto;
  overscroll-behavior: contain;
  overflow-anchor: none;
}
.action,
.row {
  border: 0;
  background: none;
  color: var(--link);
  font: inherit;
  text-align: left;
  padding: 6px 0;
  cursor: pointer;
}
.row,
form {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.row {
  border-bottom: 1px solid var(--border);
  padding: 12px 0;
  color: var(--text);
}
.row span,
textarea {
  flex: 1;
  min-width: 0;
}
.row strong {
  color: var(--link);
}
small {
  display: block;
  color: var(--text2);
  font-size: 11px;
  margin-top: 4px;
}
.bubble,
textarea {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  color: var(--text);
  font: inherit;
  padding: 10px 14px;
  white-space: pre-wrap;
}
.bubble {
  width: fit-content;
  max-width: 84%;
  margin: 8px 0;
}
.mine {
  margin-left: auto;
  background: var(--surface);
  background: color-mix(in srgb, var(--primary) 10%, var(--surface));
  border-color: var(--primary);
}
textarea {
  resize: vertical;
}
[role='alert'] {
  color: var(--danger);
}
</style>
