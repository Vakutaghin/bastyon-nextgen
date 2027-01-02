// Полоса ввода чата: недописанное сообщение ждёт в своём чате, в окне на
// компьютере курсор сразу в поле, пикер эмодзи закрывается щелчком мимо и
// клавишей Esc (и Esc при этом не уводит из чата), файл можно бросить на
// ленту сообщений, а не только на полосу ввода, отправка выключает голосовой
// ввод. Matrix, стор мессенджера, лента и движок распознавания подменены;
// поле, пикер, вложения и кнопка голосового ввода — настоящие.

import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { defineComponent, reactive } from 'vue'

import { i18n, setI18nLocale } from '@/i18n'

const mocks = vi.hoisted(() => ({
  store: null as unknown as Record<string, unknown> & { activeChatId: string | null },
  drafts: {} as Record<string, string>,
  scanHistory: vi.fn(),
  revealMessage: vi.fn(),
  revealDate: vi.fn(),
  messageTime: vi.fn(),
  toast: vi.fn(),
  stageImage: vi.fn(),
  sendFile: vi.fn(),
}))

vi.mock('@/features/messenger/store', () => ({ useMessengerStore: () => mocks.store }))
vi.mock('@/features/messenger/store/messenger-chat-store', () => ({
  useMessengerChatStore: () => ({
    drafts: mocks.drafts,
    scanHistory: mocks.scanHistory,
    revealMessage: mocks.revealMessage,
    revealDate: mocks.revealDate,
    messageTime: mocks.messageTime,
  }),
}))
vi.mock('@/services/toast/app-toast', () => ({
  appToast: { info: mocks.toast, error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}))
// Участники группы — для «Сообщения участника».
vi.mock('@/features/messenger/room/use-group-members', async () => {
  const { ref } = await import('vue')
  return {
    useGroupMembers: () => ({
      members: ref([
        { id: '@bob:host', name: 'Боб', membership: 'join', isMe: false },
        { id: '@eve:host', name: 'Ева', membership: 'join', isMe: false },
        { id: '@zed:host', name: 'Зед', membership: 'invite', isMe: false },
      ]),
    }),
  }
})
vi.mock('@/features/messenger/store/messenger-profile-cache', () => ({
  useMessengerProfileCache: () => ({ changedKeyPeers: {}, acceptChangedKeys: vi.fn() }),
}))
vi.mock('@/features/messenger/services/matrix-service', () => ({
  matrixService: { sendTyping: vi.fn(), sendRecording: vi.fn(), getClient: () => null },
}))
vi.mock('./use-typing-indicator', async () => {
  const { ref } = await import('vue')
  return { useTypingIndicator: () => ({ isTyping: ref(false), typingName: ref('') }) }
})
vi.mock('@/features/messenger/room/use-read-receipts', async () => {
  const { ref } = await import('vue')
  return { useReadReceipts: () => ({ seenIds: ref(new Set<string>()) }) }
})
vi.mock('./use-ipfs-send', async () => {
  const { ref } = await import('vue')
  return {
    useIpfsSend: () => ({ available: ref(false), sending: ref(false), sendViaIpfs: vi.fn() }),
  }
})
vi.mock('@/features/messenger/lib/support-account', async () => {
  const { ref } = await import('vue')
  return {
    SUPPORT_ACCOUNT_NAME: 'bastyon_nextgen_supp',
    supportAddress: ref('PSupport'),
    resolveSupportAddress: vi.fn(async () => 'PSupport'),
  }
})
// Движок распознавания: команды записываются, события шлёт тест.
const voice = vi.hoisted(() => ({
  calls: [] as string[],
  listeners: new Map<string, (payload: unknown) => void>(),
}))
vi.mock('@/helpers/voice-input/voice-backend', () => ({
  isTauriVoice: () => true,
  isAndroidVoice: () => false,
  voiceAvailable: () => true,
  voiceInvoke: async (cmd: string) => {
    voice.calls.push(cmd)
    if (cmd === 'asr_status')
      return {
        supported: true,
        gpu: true,
        installing: null,
        models: [{ id: 'small', size: 1, installed: true }],
      }
    return cmd === 'asr_start' ? 7 : null
  },
  voiceListen: async (event: string, cb: (payload: unknown) => void) => {
    voice.listeners.set(event, cb)
    return () => {}
  },
}))
const voiceEvent = (event: string, payload: Record<string, unknown>) =>
  voice.listeners.get(event)!({ session: 7, ...payload })

vi.mock('@/features/messenger/room/use-mesh-share', async () => {
  const { ref } = await import('vue')
  return { useMeshShare: () => ({ available: ref(false), shareAddress: vi.fn() }) }
})

import { useMessengerUiStore } from '@/features/messenger/store/messenger-ui-store'
import type { Message } from '@/features/messenger/types'
import ChatRoom from './chat-room.vue'

const MESSAGE: Message = {
  id: '$1',
  chatId: '!a:host',
  senderId: '@alice:host',
  text: 'Привет!',
  timestamp: Date.now(),
  read: true,
  status: 'read',
}

let mounted: VueWrapper | null = null

/** Кнопка голосового ввода без движка: чат зовёт у неё только `cancel`. */
const DictationStub = defineComponent({
  setup(_, { expose }) {
    expose({ cancel: () => {} })
    return () => null
  },
})

function open(
  chatId: string,
  props: Record<string, unknown> = {},
  { dictation = false } = {}
): VueWrapper {
  mocks.store.activeChatId = chatId
  useMessengerUiStore().activeChatId = chatId
  mounted = mount(ChatRoom, {
    props: { messages: [MESSAGE], ...props },
    global: {
      plugins: [i18n],
      provide: { theme: {} },
      stubs: {
        MessageList: {
          name: 'MessageList',
          props: { messages: Array, focusId: String, highlight: Array, quoteLinks: Boolean },
          template: '<div data-testid="message-list"><slot /></div>',
        },
        PkoinTransferModal: true,
        VoiceInputButton: dictation ? false : DictationStub,
        MeshRouteBar: true,
        ChatBlockControl: true,
        SupportReportBar: true,
      },
    },
    attachTo: document.body,
  })
  return mounted
}

function close(): void {
  mounted?.unmount()
  mounted = null
}

const field = (w: VueWrapper) => w.find('textarea').element as HTMLTextAreaElement

beforeAll(() => setI18nLocale('ru'))

beforeEach(() => {
  setActivePinia(createPinia())
  for (const key of Object.keys(mocks.drafts)) delete mocks.drafts[key]
  mocks.stageImage.mockReset()
  mocks.sendFile.mockReset()
  voice.calls.length = 0
  voice.listeners.clear()
  mocks.store = reactive({
    activeChatId: null,
    deleteDialog: vi.fn(),
    currentUser: { id: 'me', name: 'Я' },
    userProfiles: {},
    lastTargetAddress: null,
    activeMeshRoute: null,
    toggleMeshRoute: vi.fn(),
    shareMeshBinding: vi.fn(),
    replyToMessage: vi.fn(),
    stageImage: mocks.stageImage,
    sendFile: mocks.sendFile,
    sendAudio: vi.fn(),
    getDirectPartnerAddress: () => null,
    startChatWithAddress: vi.fn(),
  }) as typeof mocks.store
})

afterEach(close)

export { mocks, open, close, voice, voiceEvent, field, MESSAGE }
