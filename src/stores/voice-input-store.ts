import { useMicrophoneActivityStore } from '@/stores/microphone-activity-store'
import { defineStore } from 'pinia'

import { t } from '@/i18n'
import { appToast } from '@/services/toast/app-toast'
import {
  isAndroidVoice,
  voiceAvailable,
  voiceInvoke,
  voiceListen,
} from '@/helpers/voice-input/voice-backend'
import {
  DEFAULT_VOICE_PUNCTUATION,
  stripModelPunctuation,
  voicePrompt,
  type VoicePunctuation,
} from '@/helpers/voice-input/model-punctuation'

/**
 * Голосовой ввод: распознавание прямо на устройстве — на компьютере
 * (src-tauri/src/asr) и на Android (плагин VoiceInput, voice-backend). Стор
 * держит модели, скачивание, одну активную диктовку и раздаёт распознанный
 * текст полю, которое её начало: черновик фразы по ходу речи, потом её текст.
 * Если IDLE_STOP_MS не распознано ни одного нового слова, диктовка
 * выключается сама, как голосовой ввод на телефонах Xiaomi.
 */

export type VoiceModelId = 'base' | 'small' | 'turbo'

export interface VoiceModelInfo {
  id: VoiceModelId
  /** Байт к скачиванию (вместе с детектором речи, если его ещё нет). */
  size: number
  installed: boolean
  /** Работает прежний файл модели: можно скачать более быстрый нынешний. */
  upgradable?: boolean
}

export interface VoiceStatus {
  supported: boolean
  gpu: boolean
  models: VoiceModelInfo[]
  installing: VoiceModelId | null
}

export type VoicePhase = 'idle' | 'starting' | 'listening' | 'finishing'
export type VoiceModalPhase = 'consent' | 'progress' | 'error' | 'unsupported'

/** Поле, в которое диктуют (регистрирует use-voice-dictation). */
export interface DictationTarget {
  id: string
  /** Язык речи — коды интерфейса (ru, en, kr…). */
  language: () => string
  /** Текст перед курсором: подсказка модели о стиле и именах. */
  context: () => string
  /** Черновик фразы `seq`, пока её говорят: заменяет прежний черновик. */
  draft: (text: string, seq: number) => void
  /** Текст фразы `seq`: встаёт на место её черновика; пустой его убирает. */
  insert: (text: string, seq: number) => void
  /** Диктовка кончилась: оставшийся черновик становится обычным текстом. */
  settle: () => void
}

interface InstallProgress {
  model: VoiceModelId
  received: number
  total: number
}

const LS_MODEL = 'voiceInput:model'
const LS_PUNCTUATION = 'voiceInput:punctuation'
export const DEFAULT_VOICE_MODEL: VoiceModelId = 'small'
const MODEL_IDS: VoiceModelId[] = ['base', 'small', 'turbo']

/** Поля с диктовкой; не реактивно — стор хранит только id владельца. */
const targets = new Map<string, DictationTarget>()

/**
 * Столько без нового распознанного слова — и диктовка выключается сама.
 * Шум, музыка и разговор за стеной детектор речи принимает за речь, но слов
 * из них не выходит — отсчёт они не держат.
 */
export const IDLE_STOP_MS = 10_000
let idleWatch: ReturnType<typeof setInterval> | null = null
/** Когда последний раз пришло новое слово. */
let lastWords = 0
/** Последний черновик фразы: его повтор — не новые слова. */
let lastDraft = { seq: -1, text: '' }

const HAS_WORD = /[\p{L}\p{N}]/u

/** В тексте фразы `seq` есть слова, которых не было в её прошлом черновике. */
function newWords(seq: number, text: string): boolean {
  if (!HAS_WORD.test(text)) return false
  return lastDraft.seq !== seq || lastDraft.text !== text
}

function stopIdleWatch(): void {
  if (idleWatch) clearInterval(idleWatch)
  idleWatch = null
}

function loadModel(): VoiceModelId {
  try {
    const raw = localStorage.getItem(LS_MODEL)
    if (raw && (MODEL_IDS as string[]).includes(raw)) return raw as VoiceModelId
  } catch {
    // нет localStorage — модель по умолчанию
  }
  return DEFAULT_VOICE_MODEL
}

function loadPunctuation(): VoicePunctuation {
  try {
    const raw = localStorage.getItem(LS_PUNCTUATION)
    if (raw === 'voice' || raw === 'model') return raw
  } catch {
    // нет localStorage — как по умолчанию
  }
  return DEFAULT_VOICE_PUNCTUATION
}

function rawError(error: unknown): string {
  return (error instanceof Error ? error.message : String(error ?? '')).trim()
}

/** Код ошибки из Rust: «mic_error: подробности» → «mic_error». */
export function voiceErrorCode(error: unknown): string {
  return rawError(error).split(':')[0]!.trim() || 'engine_error'
}

function isWindows(): boolean {
  return typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent)
}

function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Macintosh|Mac OS X/.test(navigator.userAgent)
}

const ERROR_KEYS: Record<string, string> = {
  mic_denied: 'voiceInput.errors.micDenied',
  no_microphone: 'voiceInput.errors.noMicrophone',
  mic_busy: 'voiceInput.errors.micBusy',
  unsupported_cpu: 'voiceInput.errors.unsupportedCpu',
  tor_not_ready: 'voiceInput.errors.torNotReady',
  download_failed: 'voiceInput.errors.downloadFailed',
  hash_mismatch: 'voiceInput.errors.hashMismatch',
  size_mismatch: 'voiceInput.errors.hashMismatch',
  no_space: 'voiceInput.errors.noSpace',
  busy: 'voiceInput.errors.busy',
}

/** Текст ошибки для человека; принимает и код, и строку ошибки целиком. */
export function voiceErrorText(error: unknown): string {
  const code = voiceErrorCode(error)
  if (code === 'mic_denied' && isWindows()) return t('voiceInput.errors.micDeniedWindows')
  // На телефоне свои слова: настройки телефона, 64-битный процессор.
  if (code === 'mic_denied' && isAndroidVoice()) return t('voiceInput.errors.micDeniedAndroid')
  if (code === 'unsupported_cpu' && isAndroidVoice()) return t('voiceInput.errors.unsupportedPhone')
  return t(ERROR_KEYS[code] ?? 'voiceInput.errors.generic')
}

/**
 * Подробности ошибки без своего текста: «не сработал» ничего не говорит, а с
 * ними по скриншоту видно, что сломалось.
 */
export function voiceErrorDetails(error: unknown): string {
  if (ERROR_KEYS[voiceErrorCode(error)] || voiceErrorCode(error) === 'model_missing') return ''
  return rawError(error).slice(0, 300)
}

export const useVoiceInputStore = defineStore('voice-input', {
  state: () => ({
    available: voiceAvailable(),
    status: null as VoiceStatus | null,
    /** Выбранная модель (для скачивания и диктовки). */
    model: loadModel(),
    /** Кто ставит знаки препинания: человек голосовыми командами или модель. */
    punctuation: loadPunctuation(),
    phase: 'idle' as VoicePhase,
    /** Нажали, пока дораспознаётся хвост: с этого поля — новая запись, когда он допишется. */
    restartFor: null as string | null,
    session: null as number | null,
    /** Поле, которое сейчас диктует. */
    ownerId: null as string | null,
    level: 0,
    speaking: false,
    /** Модель загружается в память (первый раз после установки — дольше). */
    loading: false,
    /** Фраз ждут распознавания. */
    pending: 0,
    install: null as InstallProgress | null,
    modalOpen: false,
    modalPhase: 'consent' as VoiceModalPhase,
    modalError: '',
    /** Поле, которое начнёт диктовку, как только скачается модель. */
    pendingOwner: null as string | null,
    /** Последняя сессия, которую видел стор: поздние события старых — мимо. */
    lastSession: 0,
    _subscribed: false,
  }),

  getters: {
    usable(state): boolean {
      return state.available && state.status?.supported !== false
    },
    installedModels(state): VoiceModelId[] {
      return (state.status?.models ?? []).filter((m) => m.installed).map((m) => m.id)
    },
    /** Модель для диктовки: выбранная, а если она не скачана — любая скачанная. */
    activeModel(): VoiceModelId | null {
      const installed = this.installedModels
      if (installed.includes(this.model)) return this.model
      return installed[installed.length - 1] ?? null
    },
    installPercent(state): number {
      if (!state.install?.total) return 0
      return Math.min(100, Math.round((state.install.received / state.install.total) * 100))
    },
  },

  actions: {
    register(target: DictationTarget): void {
      targets.set(target.id, target)
    },

    unregister(id: string): void {
      targets.delete(id)
      if (this.pendingOwner === id) this.pendingOwner = null
    },

    setModel(model: VoiceModelId): void {
      this.model = model
      try {
        localStorage.setItem(LS_MODEL, model)
      } catch {
        // не сохранили выбор — спросим модель по умолчанию в следующий раз
      }
    },

    setPunctuation(mode: VoicePunctuation): void {
      this.punctuation = mode
      try {
        localStorage.setItem(LS_PUNCTUATION, mode)
      } catch {
        // не сохранили — до перезапуска помним в сторе
      }
    },

    /** Текст фразы для поля: в режиме «ставлю сам» — без знаков, проскочивших у модели. */
    phraseText(text: string): string {
      return this.punctuation === 'voice' ? stripModelPunctuation(text) : text
    },

    async refresh(): Promise<VoiceStatus | null> {
      if (!this.available) return null
      try {
        this.status = await voiceInvoke<VoiceStatus>('asr_status')
      } catch (e) {
        console.warn('[voice-input] asr_status failed:', e)
      }
      return this.status
    },

    /**
     * Событие этой диктовки? Rust может прислать первые события раньше, чем
     * asr_start вернёт id (ответ и события идут разными каналами): пока
     * запуск не подтверждён, принимаем новую сессию по первому событию.
     */
    owns(session: number): boolean {
      if (session === this.session) return true
      if (this.phase === 'starting' && this.session === null && session > this.lastSession) {
        this.session = session
        this.lastSession = session
        return true
      }
      return false
    },

    async subscribe(): Promise<void> {
      if (this._subscribed || !this.available) return
      this._subscribed = true
      const on = voiceListen
      await on<InstallProgress>('asr:install-progress', (p) => {
        this.install = p
      })
      await on<{ session: number; level: number; speaking: boolean }>('asr:level', (p) => {
        if (!this.owns(p.session) || this.phase === 'finishing') return
        this.level = p.level
        this.speaking = p.speaking
      })
      await on<{ session: number; loading: boolean; pending: number }>('asr:state', (p) => {
        if (!this.owns(p.session)) return
        this.loading = p.loading
        this.pending = p.pending
      })
      await on<{ session: number; seq: number; text: string }>('asr:partial', (p) => {
        if (!this.owns(p.session) || !this.ownerId) return
        if (newWords(p.seq, p.text)) lastWords = Date.now()
        lastDraft = { seq: p.seq, text: p.text }
        targets.get(this.ownerId)?.draft(this.phraseText(p.text), p.seq)
      })
      await on<{ session: number; seq: number; text: string }>('asr:text', (p) => {
        if (!this.owns(p.session) || !this.ownerId) return
        if (newWords(p.seq, p.text)) lastWords = Date.now()
        targets.get(this.ownerId)?.insert(this.phraseText(p.text), p.seq)
      })
      await on<{ session: number; reason: string; error: string | null }>('asr:end', (p) => {
        if (!this.owns(p.session)) return
        this.finishSession()
        if (p.reason === 'error' && p.error) this.reportError(p.error)
      })
    },

    finishSession(): void {
      stopIdleWatch()
      if (this.ownerId) targets.get(this.ownerId)?.settle()
      useMicrophoneActivityStore().dictation = false
      this.phase = 'idle'
      this.session = null
      this.ownerId = null
      this.level = 0
      this.speaking = false
      this.loading = false
      this.pending = 0
      const restart = this.restartFor
      this.restartFor = null
      if (restart && targets.has(restart)) void this.start(restart)
    },

    reportError(error: unknown): void {
      const code = voiceErrorCode(error)
      if (code === 'model_missing') {
        void this.refresh()
        this.openModal('consent')
        return
      }
      // Нет доступа к микрофону: клик по уведомлению открывает нужную
      // страницу системных настроек.
      if (code === 'mic_denied' && (isWindows() || isMac() || isAndroidVoice())) {
        appToast.error({
          message: voiceErrorText(error),
          description: t('voiceInput.errors.openSettings'),
          duration: 15,
          onClick: () => {
            voiceInvoke('asr_open_mic_settings').catch(() => {})
          },
        })
        return
      }
      const details = voiceErrorDetails(error)
      appToast.error({
        message: voiceErrorText(error),
        description: details || undefined,
        duration: details ? 15 : 8,
      })
    },

    openModal(phase: VoiceModalPhase, error = ''): void {
      this.modalPhase = phase
      this.modalError = error
      this.modalOpen = true
    },

    /** Кнопка поля: начать, закончить или (если уже дораспознаёт) прервать. */
    async toggle(ownerId: string): Promise<void> {
      if (this.phase === 'finishing') {
        // Кнопка уже выглядит выключенной, хвост ещё распознаётся: нажали —
        // новая запись начнётся, как только он допишется; ещё раз — передумали.
        this.restartFor = this.restartFor === ownerId ? null : ownerId
        return
      }
      if (this.ownerId === ownerId && this.phase !== 'idle') {
        await this.stop()
        return
      }
      await this.start(ownerId)
    },

    async start(ownerId: string): Promise<void> {
      const target = targets.get(ownerId)
      if (!this.available || !target) return
      await this.subscribe()
      const status = await this.refresh()
      if (!status) return
      if (!status.supported) {
        this.openModal('unsupported')
        return
      }
      const model = this.activeModel
      if (!model) {
        this.pendingOwner = ownerId
        if (!this.install) this.openModal('consent')
        else this.openModal('progress')
        return
      }
      if (this.session !== null) await this.cancel()
      const mic = useMicrophoneActivityStore()
      if (mic.call || mic.mesh || mic.message) {
        appToast.error({ message: t('messenger.calls.micBusy') })
        return
      }
      mic.dictation = true
      this.phase = 'starting'
      this.ownerId = ownerId
      this.level = 0
      this.speaking = false
      this.pending = 0
      try {
        const session = await voiceInvoke<number>('asr_start', {
          model,
          language: target.language(),
          prompt: this.punctuation === 'voice' ? voicePrompt(target.context()) : target.context(),
          punctuation: this.punctuation === 'model',
        })
        this.lastSession = Math.max(this.lastSession, session)
        // Пока ждали ответа, поле могли закрыть, отменить запуск — или
        // сессия уже закончилась с ошибкой (пришло asr:end).
        if (this.ownerId !== ownerId || (this.phase !== 'starting' && this.session !== session)) {
          if (this.session === session || this.session === null)
            void voiceInvoke('asr_cancel', { session })
          return
        }
        if (this.phase === 'starting') {
          this.session = session
          this.phase = 'listening'
          this.watchIdle()
        }
      } catch (e) {
        this.finishSession()
        this.reportError(e)
      }
    },

    /**
     * Следить, идут ли слова: IDLE_STOP_MS без нового слова — «стоп». Пока
     * модель грузится или сказанное ещё распознаётся, отсчёт стоит: слова
     * уже сказаны и вот-вот появятся.
     */
    watchIdle(): void {
      stopIdleWatch()
      lastWords = Date.now()
      lastDraft = { seq: -1, text: '' }
      idleWatch = setInterval(() => {
        if (this.phase !== 'listening') return
        if (this.loading || this.pending > 0) {
          lastWords = Date.now()
          return
        }
        if (Date.now() - lastWords >= IDLE_STOP_MS) void this.stop()
      }, 1000)
    },

    /** Закончить: сказанное дораспознается и допишется в поле. */
    async stop(): Promise<void> {
      if (this.session === null) {
        this.finishSession()
        return
      }
      stopIdleWatch()
      this.phase = 'finishing'
      this.level = 0
      this.speaking = false
      await voiceInvoke('asr_stop', { session: this.session }).catch(() => this.finishSession())
    },

    /** Прервать без хвоста: поле закрыли, или ждать распознавания не хотят. */
    async cancel(): Promise<void> {
      const session = this.session
      this.restartFor = null
      this.finishSession()
      if (session !== null) await voiceInvoke('asr_cancel', { session }).catch(() => {})
    },

    async installModel(selected?: VoiceModelId): Promise<void> {
      const model = selected ?? this.model
      if (this.install) return
      this.setModel(model)
      const info = this.status?.models.find((m) => m.id === model)
      this.install = { model, received: 0, total: info?.size ?? 0 }
      this.openModal('progress')
      try {
        await voiceInvoke('asr_install', { model })
        await this.refresh()
        const wasOpen = this.modalOpen && this.modalPhase === 'progress'
        this.modalOpen = false
        const owner = this.pendingOwner
        this.pendingOwner = null
        if (wasOpen && owner && targets.has(owner)) {
          await this.start(owner)
        } else {
          appToast.success({ message: t('voiceInput.ready') })
        }
      } catch (e) {
        if (voiceErrorCode(e) === 'cancelled') {
          this.modalOpen = false
          this.pendingOwner = null
        } else {
          this.openModal('error', String(e instanceof Error ? e.message : e))
        }
      } finally {
        this.install = null
        void this.refresh()
      }
    },

    async cancelInstall(): Promise<void> {
      await voiceInvoke('asr_cancel_install').catch(() => {})
    },

    async removeModel(model: VoiceModelId): Promise<void> {
      if (this.session !== null) await this.cancel()
      await voiceInvoke('asr_remove', { model })
      await this.refresh()
    },

    closeModal(): void {
      this.modalOpen = false
      // Скачивание продолжается в фоне; диктовку по окончании не начинаем.
      this.pendingOwner = null
    },
  },
})
