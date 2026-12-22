<script setup lang="ts">
import {
  useSessionStore,
  UiAlert,
  UiButton,
  UiCheckbox,
  UiDialog,
  UiField,
  UiInput,
} from '@nextgen/barteron/ui'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import type { DesktopAuth } from './auth'
import { NICKNAME_MAX_LENGTH } from '@nextgen/pocketnet/registration/nickname'
import { newPhrase } from '@nextgen/pocketnet/account/keys'
import { checkName } from './registration'
import type { Challenge, Progress } from '@nextgen/pocketnet/registration'

const { auth } = defineProps<{ auth: DesktopAuth }>()
const session = useSessionStore()
const router = useRouter()
const query = useQueryClient()
const { t, locale } = useI18n()
type Step =
  | 'login'
  | 'register'
  | 'backup'
  | 'resume'
  | 'captcha'
  | 'logout'
  | 'discard'
  | 'restoreError'
  | 'complete'
const step = ref<Step>(
  auth.restoreFailed
    ? 'restoreError'
    : auth.completingProfile
      ? 'complete'
      : auth.address
        ? 'logout'
        : auth.pendingName
          ? 'resume'
          : 'login'
)
const name = ref(auth.pendingName ?? '')
const remember = ref(true)
const saved = ref(false)
const visible = ref(false)
const secret = ref('')
const phrase = ref('')
const challenge = ref<Challenge>()
const answer = ref('')
const qr = ref<HTMLInputElement>()
const busy = ref(false)
const progress = ref<Progress>()
const error = ref('')
const title = computed(() =>
  t(
    step.value === 'complete'
      ? 'auth.resume'
      : step.value === 'discard' && auth.restoreFailed
        ? 'native.clear'
        : 'auth.' + step.value
  )
)
const locked = ref(auth.lockedName)
let controller: AbortController | undefined

function resetSecrets() {
  phrase.value = ''
  secret.value = ''
  visible.value = false
  saved.value = false
  answer.value = ''
}
onBeforeUnmount(() => {
  controller?.abort()
  resetSecrets()
})

function move(next: Step) {
  resetSecrets()
  error.value = ''
  step.value = next
}

async function scan(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  busy.value = true
  error.value = ''
  try {
    secret.value = ''
    const { readQr } = await import('./qr')
    secret.value = await readQr(file)
    visible.value = false
  } catch {
    error.value = 'qrError'
  } finally {
    busy.value = false
  }
}

const errors = new Set([
  'invalidKey',
  'invalidName',
  'taken',
  'wrongCaptcha',
  'limit',
  'waiting',
  'storage',
  'noWallet',
])
async function submit(refresh = false) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (step.value === 'restoreError') {
      await auth.restore()
      if (auth.restoreFailed) throw new Error('storage')
      if (auth.address) auth.close()
      else {
        name.value = auth.pendingName ?? ''
        locked.value = auth.lockedName
        move(auth.pendingName ? 'resume' : 'login')
      }
      return
    }
    if (step.value === 'logout' || step.value === 'discard') {
      await auth.clear()
      if (step.value === 'discard' && !auth.completingProfile) {
        name.value = ''
        locked.value = false
        move('login')
        return
      }
      await session.loadAccount()
      query.clear()
      auth.close()
      await router.replace({ name: 'home' })
      return
    }
    if (step.value === 'login') {
      await auth.start(secret.value.trim(), remember.value)
      if (auth.pendingName) {
        name.value = auth.pendingName
        locked.value = auth.lockedName
        move('resume')
      }
      return
    }
    if (step.value === 'register') {
      name.value = name.value.trim()
      await checkName(name.value)
      const generated = newPhrase()
      move('backup')
      phrase.value = generated
      return
    }
    if (step.value === 'complete') {
      if (!saved.value) return
      await auth.beginProfile(name.value.trim(), locale.value)
      move('resume')
    }
    if (step.value === 'backup') {
      if (!saved.value) return
      await auth.start(phrase.value, remember.value, { name: name.value, language: locale.value })
      move('resume')
    }
    controller = new AbortController()
    progress.value = 'checking'
    const response = await auth.resume(name.value.trim(), {
      signal: controller.signal,
      progress: (phase) => {
        progress.value = phase
      },
      answer:
        !refresh && step.value === 'captcha' && challenge.value
          ? { challenge: challenge.value, text: answer.value.trim() }
          : undefined,
    })
    if (response) {
      challenge.value = response
      move('captcha')
    }
  } catch (e) {
    if (controller?.signal.aborted) {
      auth.close()
      return
    }
    const code = e instanceof Error && errors.has(e.message) ? e.message : 'network'
    if (auth.pendingName) {
      locked.value = auth.lockedName
      move('resume')
    }
    error.value = code
  } finally {
    controller = undefined
    progress.value = undefined
    busy.value = false
  }
}
</script>

<template>
  <UiDialog :open="true" :title="title" :closable="!busy" :width="460" @close="auth.close">
    <form class="auth" autocomplete="off" data-testid="desktop-auth" @submit.prevent="submit()">
      <template v-if="progress">
        <UiAlert busy live>{{ t('auth.' + progress) }}</UiAlert>
        <p>{{ t('auth.later') }}</p>
        <UiButton v-if="progress !== 'sending'" variant="secondary" @click="controller?.abort()">{{
          t('ui.close')
        }}</UiButton>
      </template>
      <template v-else>
        <p v-if="step === 'restoreError'">{{ t('native.restore') }}</p>
        <template v-if="step === 'login'">
          <p>{{ t('auth.intro') }}</p>
          <UiField :label="t('auth.key')">
            <UiInput
              v-model="secret"
              :type="visible ? 'text' : 'password'"
              :disabled="busy"
              maxlength="1024"
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              autofocus
              data-testid="auth-key"
            >
              <template #suffix>
                <UiButton variant="ghost" :size="32" @click="visible = !visible">{{
                  t(visible ? 'auth.hide' : 'auth.show')
                }}</UiButton>
              </template>
            </UiInput>
          </UiField>
          <input
            ref="qr"
            hidden
            type="file"
            accept="image/jpeg,image/png,image/webp"
            @change="scan"
          />
          <UiButton variant="outline" :size="36" :disabled="busy" @click="qr?.click()">{{
            t('auth.qr')
          }}</UiButton>
        </template>
        <template v-if="step === 'register' || step === 'resume' || step === 'complete'">
          <p>{{ t(step === 'register' ? 'auth.registerHint' : 'auth.later') }}</p>
          <UiField :label="t('auth.name')" :hint="t('auth.nameHint')">
            <UiInput
              v-model="name"
              :disabled="busy || (step === 'resume' && locked)"
              autocomplete="off"
              :maxlength="NICKNAME_MAX_LENGTH"
              spellcheck="false"
              data-testid="auth-name"
            />
          </UiField>
        </template>
        <template v-if="step === 'complete'">
          <code>{{ auth.address }}</code>
          <p>{{ t('auth.publish', { name }) }}</p>
          <UiCheckbox v-model="saved" :disabled="busy">{{ t('auth.saved') }}</UiCheckbox>
        </template>
        <template v-if="step === 'backup'">
          <p>{{ t('auth.backupHint') }}</p>
          <ol class="auth__words">
            <li v-for="(word, i) in phrase.split(' ')" :key="i">
              <span>{{ i + 1 }}</span>{{ word }}
            </li>
          </ol>
          <UiCheckbox v-model="saved" :disabled="busy">{{ t('auth.saved') }}</UiCheckbox>
          <p>{{ t('auth.publish', { name }) }}</p>
        </template>
        <template v-if="step === 'captcha' && challenge">
          <img
            class="auth__captcha"
            :src="'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(challenge.img)"
            :alt="t('auth.captcha')"
          />
          <UiField :label="t('auth.solve')">
            <UiInput v-model="answer" :disabled="busy" autocomplete="off" spellcheck="false" />
          </UiField>
          <UiButton variant="ghost" :disabled="busy" @click="submit(true)">{{
            t('auth.refresh')
          }}</UiButton>
        </template>
        <template v-if="step === 'logout' || step === 'discard'">
          <p>{{ t('auth.logoutHint') }}</p>
          <code v-if="auth.address">{{ auth.address }}</code>
        </template>
        <UiCheckbox
          v-if="step === 'login' || step === 'register' || step === 'backup'"
          v-model="remember"
          :disabled="busy"
          >{{ t('auth.remember') }}</UiCheckbox
        >
        <UiAlert v-if="error" tone="danger" live>{{ t('auth.' + error) }}</UiAlert>
        <UiButton
          type="submit"
          data-testid="auth-submit"
          :variant="step === 'logout' || step === 'discard' ? 'danger' : 'primary'"
          :loading="busy"
          :disabled="
            (step === 'login' && !secret.trim()) ||
            ((step === 'backup' || step === 'complete') && !saved) ||
            (step === 'captcha' && !answer.trim()) ||
            ((step === 'register' || step === 'resume' || step === 'complete') && !name.trim())
          "
        >
          {{
            step === 'restoreError'
              ? t('ui.retry')
              : step === 'login'
                ? t('header.signIn')
                : step === 'backup' || step === 'complete'
                  ? t('auth.create')
                  : step === 'logout' || step === 'discard'
                    ? title
                    : t('ui.next')
          }}
        </UiButton>
        <UiButton
          v-if="step === 'login'"
          variant="secondary"
          data-testid="auth-register"
          :disabled="busy"
          @click="move('register')"
          >{{ t('auth.register') }}</UiButton
        >
        <UiButton
          v-else-if="step === 'resume' || step === 'captcha' || step === 'restoreError'"
          variant="ghost"
          :disabled="busy"
          @click="move('discard')"
          >{{ t(step === 'restoreError' ? 'native.clear' : 'auth.discard') }}</UiButton
        >
        <UiButton
          v-else
          variant="ghost"
          :disabled="busy"
          @click="
            step === 'logout' || step === 'complete'
              ? auth.close()
              : move(
                  step === 'backup'
                    ? 'register'
                    : step === 'discard'
                      ? auth.restoreFailed
                        ? 'restoreError'
                        : 'resume'
                      : 'login'
                )
          "
          >{{ t(step === 'logout' ? 'ui.cancel' : 'ui.back') }}</UiButton
        >
      </template>
    </form>
  </UiDialog>
</template>

<style scoped>
.auth {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.auth p {
  margin: 0;
  color: var(--text2);
  font-size: 14px;
  line-height: 1.45;
}
.auth__words {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  list-style: none;
  background: var(--primary-soft);
  padding: 16px;
  margin: 0;
  border-radius: var(--radius-m);
  gap: 12px 6px;
  user-select: text;
  font: 500 14px var(--font-mono);
}
.auth__words span {
  color: var(--text3);
  margin-right: 6px;
  font-size: 11px;
}
.auth__captcha {
  background: white;
  border-radius: var(--radius-m);
  align-self: center;
  max-width: 100%;
  height: 92px;
}
.auth code {
  overflow-wrap: anywhere;
  user-select: text;
}
</style>
