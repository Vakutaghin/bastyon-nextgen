import { t } from '@/i18n'
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { createPinia, setActivePinia, defineStore } from 'pinia'
import { useAuthStore } from './auth-store'

// ---------------------------------------------------------------------------
// vi.hoisted() — these fns are created *before* vi.mock factories run,
// so they can be referenced inside the hoisted mock bodies.
// ---------------------------------------------------------------------------

const {
  _saveMnemonic,
  _addAccountForAddress,
  _addAccountForKey,
  _getAccountsList,
  _getAccountsInfo,
  _recoverFromAccount,
  _removeAccount,
  _fetchUserState,
  _fetchUserProfile,
  _clearProfile,
  _peekPendingRegistration,
  _clearPendingRegistration,
} = vi.hoisted(() => ({
  _saveMnemonic: vi.fn().mockResolvedValue(undefined),
  _addAccountForAddress: vi.fn(),
  _addAccountForKey: vi.fn(),
  _getAccountsList: vi.fn().mockReturnValue({ accounts: [], currentAccount: null }),
  _getAccountsInfo: vi.fn().mockReturnValue([]),
  _recoverFromAccount: vi.fn().mockResolvedValue(null),
  _removeAccount: vi.fn().mockReturnValue(true),
  _fetchUserState: vi.fn().mockResolvedValue(null),
  _fetchUserProfile: vi.fn().mockResolvedValue(null),
  _clearProfile: vi.fn(),
  _peekPendingRegistration: vi.fn().mockReturnValue(null),
  _clearPendingRegistration: vi.fn(),
}))

// ---------------------------------------------------------------------------
// Mocks – we mock every heavy dependency so the store can be tested in
// isolation without crypto libs, network, or localStorage.
// ---------------------------------------------------------------------------

vi.mock('../core/keys', () => ({
  generateKeys: vi.fn(),
  recoverKeyPair: vi.fn(),
  loadBip39Russian: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../storage', () => ({
  loadEncryptedMnemonic: vi.fn().mockReturnValue({ success: false }),
  saveWasLogged: vi.fn(),
  clearAllUserData: vi.fn(),
  loadAccountsList: vi.fn().mockReturnValue({ success: false }),
  hasStoredSession: vi.fn().mockReturnValue(false),
  updateAccountName: vi.fn().mockReturnValue({ success: true }),
  // P0-1 vault: 'empty' не блокирует restore-гейт и не запускает отложенный таймер миграции.
  ensureVaultUnlocked: vi.fn().mockResolvedValue({ status: 'empty', level: 'none' }),
  ensureInitialized: vi.fn().mockResolvedValue({ status: 'unlocked', level: 'device' }),
  finalizeMigration: vi.fn(),
  destroyVault: vi.fn().mockResolvedValue(undefined),
  peekPendingRegistration: _peekPendingRegistration,
  clearPendingRegistration: _clearPendingRegistration,
  clearPendingRegistrationFor: vi.fn(),
  clearAccountScopedLocalData: vi.fn(),
}))

vi.mock('../wallet-addresses', () => ({
  deriveAndSaveWalletAddresses: vi.fn(),
}))

vi.mock('../ws', () => ({
  wsService: {
    connect: vi.fn(),
    close: vi.fn(),
    switchAccount: vi.fn(),
  },
}))

const { _resetAccountScopedStores } = vi.hoisted(() => ({
  _resetAccountScopedStores: vi.fn(async () => {}),
}))
vi.mock('./auth-store/account-scoped', () => ({
  resetAccountScopedStores: _resetAccountScopedStores,
}))

// We use the *same* `defineStore` from pinia ESM so that mock stores
// share the active pinia set via `setActivePinia` in beforeEach.
vi.mock('./keys-store', () => ({
  useKeysStore: defineStore('keys', {
    state: () => ({
      keyPair: null as any,
      address: null as string | null,
      accountsList: null as any,
    }),
    actions: {
      setKeyPair(kp: any) {
        this.keyPair = kp
        this.address = 'PTestAddress123'
      },
      clearKeys() {
        this.keyPair = null
        this.address = null
        this.accountsList = null
      },
      saveMnemonic: _saveMnemonic,
      addAccountForAddress: _addAccountForAddress,
      addAccountForKey: _addAccountForKey,
      getAccountsList: _getAccountsList,
      getAccountsInfo: _getAccountsInfo,
      recoverFromAccount: _recoverFromAccount,
      removeAccount: _removeAccount,
    },
  }),
}))

vi.mock('./profile-store', () => ({
  useProfileStore: defineStore('profile', {
    state: () => ({
      userProfile: null as any,
      userAvatarUrl: null as string | null,
      isFetchingUserState: false,
    }),
    actions: {
      fetchUserState: _fetchUserState,
      fetchUserProfile: _fetchUserProfile,
      clearProfile: _clearProfile,
    },
  }),
}))

// Prevent dynamic imports from failing (invalidateAllQueries / resetMessenger)
vi.mock('../../query-client', () => ({
  queryClient: {
    invalidateQueries: vi.fn().mockResolvedValue(undefined),
  },
}))

const { _messenger } = vi.hoisted(() => ({
  _messenger: {
    logout: vi.fn(),
    initMatrix: vi.fn().mockResolvedValue(undefined),
    purgeAccountData: vi.fn().mockResolvedValue(undefined),
  },
}))
vi.mock('@/features/messenger/store', () => ({
  useMessengerStore: vi.fn().mockReturnValue(_messenger),
}))

const { _ipfs } = vi.hoisted(() => ({
  _ipfs: { forgetAccount: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('@/stores/ipfs-store', () => ({ useIpfsStore: () => _ipfs }))

const { _uploads } = vi.hoisted(() => ({ _uploads: { forgetAccount: vi.fn() } }))
vi.mock('@/stores/video-uploads-store', () => ({ useVideoUploadsStore: () => _uploads }))

// Настройки в IndexedDB: черновики постов (поля и картинки) стираются при
// выходе и удалении аккаунта.
const { _settings } = vi.hoisted(() => ({
  _settings: {
    get: vi.fn().mockResolvedValue(undefined),
    set: vi.fn().mockResolvedValue('key'),
    remove: vi.fn().mockResolvedValue(undefined),
    removeByPrefix: vi.fn().mockResolvedValue(undefined),
  },
}))
vi.mock('@/db/apis/settings-api', () => ({ settingsAPI: _settings }))

// Сохранённые ленты: по аккаунтам, стираются вместе с ним и при выходе.
const { _feedSnapshots } = vi.hoisted(() => ({
  _feedSnapshots: {
    forgetAccount: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn().mockResolvedValue(0),
  },
}))
vi.mock('@/db/apis/feed-snapshot-api', () => ({ feedSnapshotAPI: _feedSnapshots }))

// Сохранённые имена: общие для аккаунтов, а среди них — собеседники; стираются
// при выходе и при удалении любого аккаунта.
const { _savedNames } = vi.hoisted(() => ({
  _savedNames: { forgetSavedUserNames: vi.fn().mockResolvedValue(0) },
}))
vi.mock('@/services/user-names-saved', () => _savedNames)
const { _thumbs } = vi.hoisted(() => ({
  _thumbs: { forgetAvatarThumbs: vi.fn().mockResolvedValue(0) },
}))
vi.mock('@/services/avatar-thumbs', () => _thumbs)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fakeKeyPair() {
  return {
    privateKey: Buffer.from('ab'.repeat(32), 'hex'),
    publicKey: Buffer.from('cd'.repeat(33), 'hex'),
    ecPair: {} as any,
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('auth-store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    // Re-set default returns after clearAllMocks
    _saveMnemonic.mockResolvedValue(undefined)
    _getAccountsList.mockReturnValue({ accounts: [], currentAccount: null })
    _getAccountsInfo.mockReturnValue([])
    _recoverFromAccount.mockResolvedValue(null)
    _removeAccount.mockReturnValue(true)
    _fetchUserState.mockResolvedValue(null)
    _fetchUserProfile.mockResolvedValue(null)
  })

  // ── Initial state ──────────────────────────────────────────────────────

  describe('initial state', () => {
    it('should start unauthenticated', () => {
      const store = useAuthStore()
      expect(store.isAuthenticated).toBe(false)
      expect(store.authState).toBe('unauthenticated')
    })

    it('should have null address, keyPair, userProfile', () => {
      const store = useAuthStore()
      expect(store.address).toBeNull()
      expect(store.keyPair).toBeNull()
      expect(store.userProfile).toBeNull()
    })

    it('should not be loading and have no error', () => {
      const store = useAuthStore()
      expect(store.isLoading).toBe(false)
      expect(store.error).toBeNull()
    })

    it('should have null userAvatarUrl and accountsList', () => {
      const store = useAuthStore()
      expect(store.userAvatarUrl).toBeNull()
      expect(store.accountsList).toBeNull()
    })
  })

  // ── Getters ────────────────────────────────────────────────────────────

  describe('getters', () => {
    it('isUserAuthenticated returns false when not authenticated', () => {
      const store = useAuthStore()
      expect(store.isUserAuthenticated).toBe(false)
    })

    it('isUserAuthenticated returns false when isAuthenticated=true but authState!="authenticated"', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.authState = 'authenticating'
      expect(store.isUserAuthenticated).toBe(false)
    })

    it('isUserAuthenticated returns true when both conditions met', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.authState = 'authenticated'
      expect(store.isUserAuthenticated).toBe(true)
    })

    it('getUserAddress returns the current address', () => {
      const store = useAuthStore()
      expect(store.getUserAddress).toBeNull()
      store.address = 'PAddr123'
      expect(store.getUserAddress).toBe('PAddr123')
    })

    it('getKeyPair returns the current keyPair', () => {
      const store = useAuthStore()
      expect(store.getKeyPair).toBeNull()
      const kp = fakeKeyPair()
      store.keyPair = kp
      // Pinia getters return reactive proxies; use deep equality
      expect(store.getKeyPair).toEqual(kp)
    })

    it('isAuthLoading reflects isLoading state', () => {
      const store = useAuthStore()
      expect(store.isAuthLoading).toBe(false)
      store.isLoading = true
      expect(store.isAuthLoading).toBe(true)
    })

    it('getAuthError reflects error state', () => {
      const store = useAuthStore()
      expect(store.getAuthError).toBeNull()
      store.error = 'something went wrong'
      expect(store.getAuthError).toBe('something went wrong')
    })

    it('getUserProfile returns the profile', () => {
      const store = useAuthStore()
      expect(store.getUserProfile).toBeNull()
      const profile = { address: 'PAddr', name: 'Alice' } as any
      store.userProfile = profile
      expect(store.getUserProfile).toEqual(profile)
    })

    it('getUserAvatarUrl returns userAvatarUrl when set directly', () => {
      const store = useAuthStore()
      store.userAvatarUrl = 'https://avatar.url/img.png'
      expect(store.getUserAvatarUrl).toBe('https://avatar.url/img.png')
    })

    it('getUserAvatarUrl falls back to profile.i', () => {
      const store = useAuthStore()
      store.userProfile = { i: 'https://profile.img/avatar.jpg' } as any
      expect(store.getUserAvatarUrl).toBe('https://profile.img/avatar.jpg')
    })

    it('getUserAvatarUrl returns null when nothing set', () => {
      const store = useAuthStore()
      expect(store.getUserAvatarUrl).toBeNull()
    })

    it('getUserState returns profile if it contains score_unspent or post_unspent', () => {
      const store = useAuthStore()
      expect(store.getUserState).toBeNull()

      const stateData = { address: 'PAddr', score_unspent: 5 } as any
      store.userProfile = stateData
      expect(store.getUserState).toEqual(stateData)
    })

    it('getUserState returns null for profile without state fields', () => {
      const store = useAuthStore()
      store.userProfile = { address: 'PAddr', name: 'Alice' } as any
      expect(store.getUserState).toBeNull()
    })

    it('hasUserState returns true when state fields present', () => {
      const store = useAuthStore()
      expect(store.hasUserState).toBe(false)
      store.userProfile = { post_unspent: 3 } as any
      expect(store.hasUserState).toBe(true)
    })
  })

  // ── Helper actions ─────────────────────────────────────────────────────

  describe('setLoading', () => {
    it('should update isLoading', () => {
      const store = useAuthStore()
      store.setLoading(true)
      expect(store.isLoading).toBe(true)
      store.setLoading(false)
      expect(store.isLoading).toBe(false)
    })
  })

  describe('setError', () => {
    it('should set the error string and move authState to "error"', () => {
      const store = useAuthStore()
      store.setError('Network failure')
      expect(store.error).toBe('Network failure')
      expect(store.authState).toBe('error')
    })

    it('should accept null to clear the error without changing authState to error', () => {
      const store = useAuthStore()
      store.setError(null)
      expect(store.error).toBeNull()
      // null is falsy so authState should NOT be moved to 'error'
      expect(store.authState).toBe('unauthenticated')
    })
  })

  describe('clearError', () => {
    it('should clear the error and restore authState based on isAuthenticated (false)', () => {
      const store = useAuthStore()
      store.setError('oops')
      store.clearError()
      expect(store.error).toBeNull()
      expect(store.authState).toBe('unauthenticated')
    })

    it('should restore authState to "authenticated" if isAuthenticated is true', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.setError('oops')
      store.clearError()
      expect(store.authState).toBe('authenticated')
    })
  })

  describe('resetAuthOnRegistrationError', () => {
    it('should reset auth-related state', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.authState = 'authenticated'
      store.address = 'PAddr'
      store.keyPair = fakeKeyPair()

      store.resetAuthOnRegistrationError()

      expect(store.isAuthenticated).toBe(false)
      expect(store.authState).toBe('unauthenticated')
      expect(store.address).toBeNull()
      expect(store.keyPair).toBeNull()
    })
  })

  // ── Auth state transitions ─────────────────────────────────────────────

  describe('auth state transitions', () => {
    it('unauthenticated -> authenticating -> authenticated (happy path)', () => {
      const store = useAuthStore()
      expect(store.authState).toBe('unauthenticated')

      store.authState = 'authenticating'
      expect(store.authState).toBe('authenticating')

      store.isAuthenticated = true
      store.authState = 'authenticated'
      expect(store.authState).toBe('authenticated')
      expect(store.isUserAuthenticated).toBe(true)
    })

    it('unauthenticated -> authenticating -> error', () => {
      const store = useAuthStore()
      store.authState = 'authenticating'
      store.setError('Auth failed')

      expect(store.authState).toBe('error')
      expect(store.isUserAuthenticated).toBe(false)
    })

    it('authenticated -> unauthenticated (sign out path)', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.authState = 'authenticated'

      store.isAuthenticated = false
      store.authState = 'unauthenticated'

      expect(store.isUserAuthenticated).toBe(false)
      expect(store.authState).toBe('unauthenticated')
    })

    it('error -> cleared back to unauthenticated', () => {
      const store = useAuthStore()
      store.setError('fail')
      expect(store.authState).toBe('error')

      store.clearError()
      expect(store.authState).toBe('unauthenticated')
    })

    it('error -> cleared back to authenticated if isAuthenticated', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.setError('transient')
      expect(store.authState).toBe('error')

      store.clearError()
      expect(store.authState).toBe('authenticated')
    })
  })

  // ── validateAuth ───────────────────────────────────────────────────────

  describe('validateAuth', () => {
    it('returns false when not authenticated', () => {
      const store = useAuthStore()
      expect(store.validateAuth()).toBe(false)
    })

    it('returns false when authenticated but missing keyPair', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.address = 'PAddr'
      expect(store.validateAuth()).toBe(false)
    })

    it('returns false when authenticated but missing address', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.keyPair = fakeKeyPair()
      expect(store.validateAuth()).toBe(false)
    })

    it('returns false when address is empty string', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.keyPair = fakeKeyPair()
      store.address = ''
      expect(store.validateAuth()).toBe(false)
    })

    it('returns true when fully authenticated with keyPair and valid address', () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.keyPair = fakeKeyPair()
      store.address = 'PAddr123'
      expect(store.validateAuth()).toBe(true)
    })
  })

  // ── isItMe ─────────────────────────────────────────────────────────────

  describe('isItMe', () => {
    it('returns false when argument is null', () => {
      const store = useAuthStore()
      store.address = 'PAddr'
      expect(store.isItMe(null)).toBe(false)
    })

    it('returns false when store address is null', () => {
      const store = useAuthStore()
      expect(store.isItMe('PAddr')).toBe(false)
    })

    it('returns false when addresses differ', () => {
      const store = useAuthStore()
      store.address = 'PAddr1'
      expect(store.isItMe('PAddr2')).toBe(false)
    })

    it('returns true when addresses match', () => {
      const store = useAuthStore()
      store.address = 'PAddr123'
      expect(store.isItMe('PAddr123')).toBe(true)
    })
  })

  // ── signOut ────────────────────────────────────────────────────────────

  describe('signOut', () => {
    it('should reset all auth-related state', async () => {
      const store = useAuthStore()
      store.isAuthenticated = true
      store.authState = 'authenticated'
      store.address = 'PAddr'
      store.keyPair = fakeKeyPair()
      store.userProfile = { address: 'PAddr' } as any
      store.userAvatarUrl = 'https://img.url'
      store.error = 'previous error'
      store.accountsList = { accounts: [], currentAccount: null }

      await store.signOut()

      expect(store.isAuthenticated).toBe(false)
      expect(store.authState).toBe('unauthenticated')
      expect(store.address).toBeNull()
      expect(store.keyPair).toBeNull()
      expect(store.userProfile).toBeNull()
      expect(store.userAvatarUrl).toBeNull()
      expect(store.error).toBeNull()
      expect(store.accountsList).toBeNull()
      expect(store.isLoading).toBe(false)
    })

    it('X9: выход сбрасывает пер-аккаунтные сторы и закрывает WS (switchAccount(null))', async () => {
      const { wsService } = await import('../ws')
      const store = useAuthStore()
      await store.signOut()
      expect(_resetAccountScopedStores).toHaveBeenCalled()
      expect(wsService.switchAccount).toHaveBeenCalledWith(null)
    })

    it('черновики постов в IndexedDB уходят вместе с их текстом из localStorage (V14)', async () => {
      const store = useAuthStore()
      await store.signOut()
      expect(_settings.removeByPrefix).toHaveBeenCalledWith('bastyon_post_draft')
    })

    it('сохранённые ленты стираются при выходе: в «Подписках» видно, на кого подписан', async () => {
      const store = useAuthStore()
      await store.signOut()
      expect(_feedSnapshots.clear).toHaveBeenCalled()
      expect(_savedNames.forgetSavedUserNames).toHaveBeenCalled()
      expect(_thumbs.forgetAvatarThumbs).toHaveBeenCalled()
    })

    it('should call clearAllUserData()', async () => {
      const { clearAllUserData } = await import('../storage')
      const store = useAuthStore()
      await store.signOut()
      expect(clearAllUserData).toHaveBeenCalled()
    })

    it('should call keys-store clearKeys and profile-store clearProfile', async () => {
      const store = useAuthStore()
      await store.signOut()

      const { useKeysStore } = await import('./keys-store')
      const keysStore = useKeysStore()
      expect(keysStore.keyPair).toBeNull()
      expect(keysStore.address).toBeNull()

      expect(_clearProfile).toHaveBeenCalled()
    })
  })

  // ── removeAccount ──────────────────────────────────────────────────────

  describe('removeAccount: локальные данные мессенджера (V15/Р6)', () => {
    // Данные удалённого стираются в фоне, а модули для этого стор берёт
    // динамическим импортом. Эти три не подменены, и первый импорт на холодную
    // дольше секунды ожидания vi.waitFor — тест падал на свежем раннере CI.
    beforeAll(async () => {
      await Promise.all([
        import('@/db/apis/favorites-api'),
        import('@/stores/search-store-consts'),
        import('@/stores/notification-settings-store'),
      ])
    }, 30_000)

    async function signedInAs(address: string, others: string[]) {
      const { useKeysStore } = await import('./keys-store')
      const keys = useKeysStore()
      const list = (addresses: string[]) => ({
        accounts: addresses.map((a) => ({ address: a, encryptedMnemonic: '', lastUsed: 0 })),
        currentAccount: addresses[0] ?? null,
      })
      keys.address = address
      keys.keyPair = fakeKeyPair()
      keys.accountsList = list([address, ...others])
      _removeAccount.mockImplementation((removed: string) => {
        const left = (keys.accountsList?.accounts ?? []).map((a) => a.address)
        keys.accountsList = list(left.filter((a) => a !== removed))
        return true
      })
      _recoverFromAccount.mockImplementation(async (next: string) => {
        keys.address = next
        keys.keyPair = fakeKeyPair()
        return true
      })
      const store = useAuthStore()
      store._syncFromKeysStore()
      store.isAuthenticated = true
      return store
    }

    it('текущий при других: клиент удалённого остановлен до смены, его данные стёрты', async () => {
      const store = await signedInAs('PCur', ['POther'])

      await store.removeAccount('PCur')

      expect(store.address).toBe('POther')
      expect(_messenger.purgeAccountData).toHaveBeenCalledWith('PCur')
      // Остановка — раньше входа в следующий аккаунт: клиент держит свою БД синка.
      expect(_messenger.logout.mock.invocationCallOrder[0]).toBeLessThan(
        _recoverFromAccount.mock.invocationCallOrder[0]!
      )
    })

    it('не текущий: мессенджер текущего не трогаем, данные удалённого стираем', async () => {
      const store = await signedInAs('PCur', ['POther'])

      await store.removeAccount('POther')

      expect(store.address).toBe('PCur')
      expect(_messenger.logout).not.toHaveBeenCalled()
      expect(_messenger.purgeAccountData).toHaveBeenCalledWith('POther')
    })

    it('черновик поста удалённого аккаунта стирается, остальные черновики — нет', async () => {
      const store = await signedInAs('PCur', ['POther'])

      await store.removeAccount('POther')

      await vi.waitFor(() => {
        expect(_settings.remove).toHaveBeenCalledWith('bastyon_post_draft_fields:POther')
        expect(_settings.remove).toHaveBeenCalledWith('bastyon_post_draft_images:POther')
        expect(_feedSnapshots.forgetAccount).toHaveBeenCalledWith('POther')
        expect(_savedNames.forgetSavedUserNames).toHaveBeenCalled()
        expect(_thumbs.forgetAvatarThumbs).toHaveBeenCalled()
      })
      expect(_settings.removeByPrefix).not.toHaveBeenCalled()
      expect(_feedSnapshots.clear).not.toHaveBeenCalled()
    })

    it('последний аккаунт: стираются все черновики, и гостя тоже', async () => {
      const store = await signedInAs('PCur', [])
      await store.removeAccount('PCur')
      await vi.waitFor(() =>
        expect(_settings.removeByPrefix).toHaveBeenCalledWith('bastyon_post_draft')
      )
    })

    it('последний: всё стирает выход из аккаунта', async () => {
      const store = await signedInAs('PCur', [])

      await store.removeAccount('PCur')

      expect(store.isAuthenticated).toBe(false)
      expect(_messenger.purgeAccountData).not.toHaveBeenCalled()
    })

    it('«Мои файлы» удалённого аккаунта этот компьютер больше не раздаёт — в любом случае', async () => {
      for (const [current, others, removed] of [
        ['PCur', ['POther'], 'POther'],
        ['PCur', ['POther'], 'PCur'],
        ['PCur', [], 'PCur'],
      ] as const) {
        _ipfs.forgetAccount.mockClear()
        const store = await signedInAs(current, [...others])

        await store.removeAccount(removed)
        await vi.dynamicImportSettled()

        expect(_ipfs.forgetAccount).toHaveBeenCalledWith(removed)
      }
    })

    it('недогруженные видео удалённого аккаунта отменяются: его ключей больше нет', async () => {
      const store = await signedInAs('PCur', ['POther'])

      await store.removeAccount('POther')
      await vi.dynamicImportSettled()

      expect(_uploads.forgetAccount).toHaveBeenCalledWith('POther')
    })
  })

  // ── _syncFromKeysStore / _syncFromProfileStore ─────────────────────────

  describe('_syncFromKeysStore', () => {
    it('should copy keyPair, address, and accountsList from keys store', () => {
      const store = useAuthStore()

      const kp = fakeKeyPair()
      store.setKeyPair(kp)

      // After setKeyPair -> keys-store.setKeyPair -> address = 'PTestAddress123'
      expect(store.keyPair).toEqual(kp)
      expect(store.address).toBe('PTestAddress123')
    })
  })

  describe('_syncFromProfileStore', () => {
    it('should copy profile data from profile store', () => {
      const store = useAuthStore()

      store._syncFromProfileStore()

      expect(store.userProfile).toBeNull()
      expect(store.userAvatarUrl).toBeNull()
      expect(store.isFetchingUserState).toBe(false)
    })
  })

  // ── register ───────────────────────────────────────────────────────────

  describe('register', () => {
    it('should generate keys, authenticate, and return mnemonic + address + keyPair', async () => {
      const { generateKeys } = await import('../core/keys')
      const kp = fakeKeyPair()
      ;(generateKeys as any).mockReturnValue({
        mnemonic: 'word1 word2 word3 word4 word5 word6 word7 word8 word9 word10 word11 word12',
        keyPair: kp,
      })

      vi.doMock('../core/addresses', () => ({
        generateAddressFromKeyPair: vi.fn().mockReturnValue({
          addressInfo: { address: 'PRegisteredAddr' },
        }),
      }))

      const store = useAuthStore()
      const result = await store.register()

      expect(result.mnemonic).toBe(
        'word1 word2 word3 word4 word5 word6 word7 word8 word9 word10 word11 word12'
      )
      expect(result.keyPair).toEqual(kp)
      expect(store.isAuthenticated).toBe(true)
      expect(store.authState).toBe('authenticated')
      expect(store.isLoading).toBe(false)
      // Сокет прежнего аккаунта переоткрывается под новый адрес.
      const { wsService } = await import('../ws')
      expect(wsService.switchAccount).toHaveBeenCalledWith(store.address)
    })

    it('should transition through authenticating state', async () => {
      const { generateKeys } = await import('../core/keys')
      const kp = fakeKeyPair()
      ;(generateKeys as any).mockReturnValue({ mnemonic: 'mnemonic words', keyPair: kp })

      vi.doMock('../core/addresses', () => ({
        generateAddressFromKeyPair: vi.fn().mockReturnValue({
          addressInfo: { address: 'PAddr' },
        }),
      }))

      const store = useAuthStore()
      const states: string[] = []
      store.$subscribe(() => {
        states.push(store.authState)
      })

      await store.register()

      expect(states).toContain('authenticating')
      expect(store.authState).toBe('authenticated')
    })

    it('should reset state and throw on failure', async () => {
      const { generateKeys } = await import('../core/keys')
      ;(generateKeys as any).mockImplementation(() => {
        throw new Error('Key generation failed')
      })

      const store = useAuthStore()

      await expect(store.register()).rejects.toThrow('Key generation failed')

      expect(store.isAuthenticated).toBe(false)
      // The catch block sets authState='unauthenticated' then calls setError()
      // which overrides it to 'error' when a non-null error string is passed.
      expect(store.authState).toBe('error')
      expect(store.address).toBeNull()
      expect(store.keyPair).toBeNull()
      expect(store.error).toBe('Key generation failed')
      expect(store.isLoading).toBe(false)
    })
  })

  // ── Смена аккаунта: сброс и accountEpoch ───────────────────────────────

  describe('смена аккаунта', () => {
    async function mockNewKeys(): Promise<void> {
      const { generateKeys } = await import('../core/keys')
      ;(generateKeys as any).mockReturnValue({ mnemonic: 'mnemonic words', keyPair: fakeKeyPair() })
      vi.doMock('../core/addresses', () => ({
        generateAddressFromKeyPair: vi.fn().mockReturnValue({
          addressInfo: { address: 'PTestAddress123' },
        }),
      }))
    }

    it('регистрация не заменяет ключи, пока хранилище недоступно', async () => {
      await mockNewKeys()
      const { ensureInitialized } = await import('../storage')
      vi.mocked(ensureInitialized).mockResolvedValueOnce({
        status: 'storage-unavailable',
        level: 'device',
      })
      const store = useAuthStore()
      const setKeyPair = vi.spyOn(store, 'setKeyPair')
      await expect(store.register({ saveAfterRegistration: true })).rejects.toThrow(
        t('vault.writeBlocked')
      )
      expect(setKeyPair).not.toHaveBeenCalled()
      expect(_saveMnemonic).not.toHaveBeenCalled()
      expect(_addAccountForAddress).not.toHaveBeenCalled()
      expect(store.isAuthenticated).toBe(false)
    })

    it('регистрация второго аккаунта сбрасывает данные первого, мессенджер только останавливает', async () => {
      await mockNewKeys()
      const store = useAuthStore()
      store.$patch({
        isAuthenticated: true,
        authState: 'authenticated',
        address: 'PFirstAccount',
        keyPair: fakeKeyPair() as any,
      })

      await store.register({ saveAfterRegistration: true })

      expect(_resetAccountScopedStores).toHaveBeenCalledWith('PTestAddress123')
      expect(store.accountEpoch).toBe(1)
      await vi.waitFor(() => expect(_messenger.logout).toHaveBeenCalledWith({ purge: false }))
      expect(_messenger.initMatrix).not.toHaveBeenCalled()
    })

    it('первая регистрация гостя — не смена аккаунта', async () => {
      await mockNewKeys()
      const store = useAuthStore()

      await store.register()

      expect(_resetAccountScopedStores).not.toHaveBeenCalled()
      expect(store.accountEpoch).toBe(0)
    })

    it('accountEpoch растёт, когда сторы уже сброшены под новый адрес', async () => {
      const store = useAuthStore()
      let epochAtReset = -1
      _resetAccountScopedStores.mockImplementationOnce(async () => {
        epochAtReset = store.accountEpoch
      })

      await store.resetForAccount('PNext')

      expect(epochAtReset).toBe(0)
      expect(store.accountEpoch).toBe(1)
    })
  })

  // ── signIn ─────────────────────────────────────────────────────────────

  describe('signIn', () => {
    it('should return { success: false } when privateKey is empty', async () => {
      const store = useAuthStore()
      const result = await store.signIn({ privateKey: '' })

      expect(result.success).toBe(false)
      expect(result.error).toBeDefined()
      expect(store.authState).toBe('error')
    })

    it('should return { success: false } when recoverKeyPair returns null', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      ;(recoverKeyPair as any).mockReturnValue(null)

      const store = useAuthStore()
      const result = await store.signIn({ privateKey: 'some-invalid-key' })

      expect(result.success).toBe(false)
      // На языке интерфейса, а не «Failed to recover key pair».
      expect(result.error).toBe(t('accountMsg.invalidSecret'))
    })

    it('should authenticate successfully with valid key', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      const kp = fakeKeyPair()
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: kp,
        format: 'hex',
        source: 'deadbeef',
      })

      const store = useAuthStore()
      const result = await store.signIn({ privateKey: 'deadbeef' })

      expect(result.success).toBe(true)
      expect(store.isAuthenticated).toBe(true)
      expect(store.authState).toBe('authenticated')
      expect(store.isLoading).toBe(false)
    })

    it('should persist the raw key (so the session survives reload) for non-mnemonic login', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      const kp = fakeKeyPair()
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: kp,
        format: 'hex',
        source: 'deadbeef',
      })

      const store = useAuthStore()
      await store.signIn({ privateKey: 'deadbeef' })

      // Регрессия: вход по приватному ключу обязан сохранить ключ, иначе
      // restoreSession() не поднимет сессию после перезагрузки.
      expect(_addAccountForKey).toHaveBeenCalledWith('PTestAddress123', 'deadbeef')
      expect(_saveMnemonic).not.toHaveBeenCalled()
    })

    it('should call saveWasLogged after successful sign in', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      const { saveWasLogged } = await import('../storage')
      const kp = fakeKeyPair()
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: kp,
        format: 'hex',
        source: 'deadbeef',
      })

      const store = useAuthStore()
      await store.signIn({ privateKey: 'deadbeef' })

      expect(saveWasLogged).toHaveBeenCalledWith(true)
    })

    it('should call wsService.connect on successful sign in', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      const { wsService } = await import('../ws')
      const kp = fakeKeyPair()
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: kp,
        format: 'hex',
        source: 'deadbeef',
      })

      const store = useAuthStore()
      await store.signIn({ privateKey: 'deadbeef' })

      // X9: WS переподключается на новый адрес через switchAccount, сторы сброшены.
      expect(wsService.switchAccount).toHaveBeenCalledWith(store.address)
      expect(_resetAccountScopedStores).toHaveBeenCalled()
    })

    it('S11: isAuthenticated ставится только после персиста ключей', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      const kp = fakeKeyPair()
      vi.mocked(recoverKeyPair).mockReturnValue({ keyPair: kp, format: 'hex' })
      const store = useAuthStore()
      let authenticatedAtPersist: boolean | null = null
      _addAccountForKey.mockImplementationOnce(() => {
        authenticatedAtPersist = store.isAuthenticated
      })
      await store.signIn({ privateKey: 'deadbeef' })
      expect(authenticatedAtPersist).toBe(false)
      expect(store.isAuthenticated).toBe(true)
    })

    it('should save mnemonic when recovery format is "mnemonic"', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      const kp = fakeKeyPair()
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: kp,
        format: 'mnemonic',
        source: 'word1 word2 word3',
      })

      const store = useAuthStore()
      await store.signIn({ privateKey: 'word1 word2 word3' })

      expect(_saveMnemonic).toHaveBeenCalledWith('word1 word2 word3')
    })

    // ── отмена входа через AbortSignal ──────────────────────────────────
    it('returns cancelled without touching state when signal is already aborted', async () => {
      const controller = new AbortController()
      controller.abort()

      const store = useAuthStore()
      const result = await store.signIn({ privateKey: 'deadbeef' }, { signal: controller.signal })

      expect(result).toEqual({ success: false, cancelled: true })
      expect(store.isAuthenticated).toBe(false)
      expect(_saveMnemonic).not.toHaveBeenCalled()
    })

    it('aborts cleanly during dictionary load — no login, no secret written', async () => {
      const { recoverKeyPair, loadBip39Russian } = await import('../core/keys')
      const controller = new AbortController()
      // Пользователь нажал «Отмена», пока грузился словарь bip39.
      ;(loadBip39Russian as any).mockImplementationOnce(async () => {
        controller.abort()
      })
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: fakeKeyPair(),
        format: 'mnemonic',
        source: 'word1 word2 word3',
      })

      const store = useAuthStore()
      const result = await store.signIn(
        { privateKey: 'word1 word2 word3' },
        { signal: controller.signal }
      )

      expect(result.cancelled).toBe(true)
      expect(result.success).toBe(false)
      expect(store.isAuthenticated).toBe(false)
      expect(store.isLoading).toBe(false)
      expect(_saveMnemonic).not.toHaveBeenCalled()
    })

    it.each(['needs-reset', 'storage-unavailable', 'needs-passphrase'] as const)(
      'blocks sign-in before changing keys when vault reports %s',
      async (status) => {
        const { recoverKeyPair } = await import('../core/keys')
        const { ensureInitialized } = await import('../storage')
        vi.mocked(ensureInitialized).mockResolvedValueOnce({ status, level: 'device' })
        vi.mocked(recoverKeyPair).mockReturnValueOnce({
          keyPair: fakeKeyPair(),
          format: 'mnemonic',
        })
        const store = useAuthStore()
        const setKeyPair = vi.spyOn(store, 'setKeyPair')
        const result = await store.signIn({ privateKey: 'test' })
        expect(result.success).toBe(false)
        expect(store.isAuthenticated).toBe(false)
        expect(setKeyPair).not.toHaveBeenCalled()
        expect(_saveMnemonic).not.toHaveBeenCalled()
        expect(_addAccountForAddress).not.toHaveBeenCalled()
      }
    )

    it('aborts before writing the secret when cancelled during vault init', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      const { ensureInitialized } = await import('../storage')
      const controller = new AbortController()
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: fakeKeyPair(),
        format: 'mnemonic',
        source: 'word1 word2 word3',
      })
      // Отмена приходит, пока поднимается сейф — секрет ещё не записан.
      ;(ensureInitialized as any).mockImplementationOnce(async () => {
        controller.abort()
        return { status: 'unlocked', level: 'device' }
      })

      const store = useAuthStore()
      const result = await store.signIn(
        { privateKey: 'word1 word2 word3' },
        { signal: controller.signal }
      )

      expect(result.cancelled).toBe(true)
      expect(store.isAuthenticated).toBe(false)
      expect(_saveMnemonic).not.toHaveBeenCalled()
    })
  })

  // ── fetchUserState (delegated) ─────────────────────────────────────────

  describe('fetchUserState', () => {
    it('should delegate to profile-store and sync result', async () => {
      const store = useAuthStore()
      store.address = 'PAddr'

      const result = await store.fetchUserState()

      expect(result).toBeNull()
      expect(store.isLoading).toBe(false)
      expect(_fetchUserState).toHaveBeenCalledWith('PAddr')
    })

    it('should set error on failure', async () => {
      _fetchUserState.mockRejectedValueOnce(new Error('Network error'))

      const store = useAuthStore()
      store.address = 'PAddr'
      const result = await store.fetchUserState()

      expect(result).toBeNull()
      expect(store.error).toBe('Network error')
      expect(store.isLoading).toBe(false)
    })
  })

  // ── fetchUserProfile (delegated) ───────────────────────────────────────

  describe('fetchUserProfile', () => {
    it('should return null when no address is provided and store has no address', async () => {
      const store = useAuthStore()
      const result = await store.fetchUserProfile()
      expect(result).toBeNull()
    })

    it('should delegate to profile-store with the given address', async () => {
      const mockProfile = { address: 'PTarget', name: 'Bob' }
      _fetchUserProfile.mockResolvedValueOnce(mockProfile)

      const store = useAuthStore()
      const result = await store.fetchUserProfile('PTarget')

      expect(_fetchUserProfile).toHaveBeenCalledWith('PTarget')
      expect(result).toEqual(mockProfile)
      expect(store.isLoading).toBe(false)
    })

    it('should use store address when no address argument is given', async () => {
      const mockProfile = { address: 'PMyAddr', name: 'Me' }
      _fetchUserProfile.mockResolvedValueOnce(mockProfile)

      const store = useAuthStore()
      store.address = 'PMyAddr'
      const result = await store.fetchUserProfile()

      expect(_fetchUserProfile).toHaveBeenCalledWith('PMyAddr')
      expect(result).toEqual(mockProfile)
    })

    it('should set error on failure', async () => {
      _fetchUserProfile.mockRejectedValueOnce(new Error('Profile fetch failed'))

      const store = useAuthStore()
      const result = await store.fetchUserProfile('PAddr')

      expect(result).toBeNull()
      expect(store.error).toBe('Profile fetch failed')
      expect(store.isLoading).toBe(false)
    })
  })

  // ── V11: «Добавить аккаунт» поверх живой сессии ─────────────────────────
  describe('signIn поверх существующей сессии (V11)', () => {
    async function authenticatedAs(address: string) {
      const { recoverKeyPair } = await import('../core/keys')
      const kp = fakeKeyPair()
      ;(recoverKeyPair as any).mockReturnValue({ keyPair: kp, format: 'hex' })
      const store = useAuthStore()
      await store.signIn({ privateKey: 'k1' })
      // мок keys-store всегда выводит PTestAddress123; фиксируем адрес явно
      store.address = address
      return { store, kp }
    }

    it('опечатка в мнемонике не роняет текущую сессию', async () => {
      const { store, kp } = await authenticatedAs('PPrev')
      const { recoverKeyPair } = await import('../core/keys')
      ;(recoverKeyPair as any).mockReturnValue(null)

      const result = await store.signIn({ privateKey: 'typo' })

      expect(result.success).toBe(false)
      expect(result.previousAddress).toBe('PPrev')
      expect(store.isUserAuthenticated).toBe(true)
      expect(store.keyPair?.privateKey).toEqual(kp.privateKey)
      expect(store.error).toBe(t('accountMsg.invalidSecret'))
    })

    it('отмена во время входа возвращает прежнюю сессию, а не «не авторизован»', async () => {
      const { store, kp } = await authenticatedAs('PPrev')
      const { recoverKeyPair } = await import('../core/keys')
      ;(recoverKeyPair as any).mockReturnValue({
        keyPair: fakeKeyPair(),
        format: 'hex',
        source: 'k2',
      })
      const ctrl = new AbortController()
      ctrl.abort()
      // aborted до старта — состояние вообще не трогается
      expect(await store.signIn({ privateKey: 'k2' }, { signal: ctrl.signal })).toEqual({
        success: false,
        cancelled: true,
      })

      const late = new AbortController()
      const { loadBip39Russian } = await import('../core/keys')
      ;(loadBip39Russian as any).mockImplementationOnce(async () => late.abort())
      const result = await store.signIn({ privateKey: 'k2' }, { signal: late.signal })
      expect(result).toMatchObject({ success: false, cancelled: true, previousAddress: 'PPrev' })
      expect(store.isUserAuthenticated).toBe(true)
      expect(store.keyPair?.privateKey).toEqual(kp.privateKey)
    })

    it('без прежней сессии ошибка входа по-прежнему оставляет «не авторизован»', async () => {
      const { recoverKeyPair } = await import('../core/keys')
      ;(recoverKeyPair as any).mockReturnValue(null)
      const store = useAuthStore()
      const result = await store.signIn({ privateKey: 'typo' })
      expect(result.success).toBe(false)
      expect(result.previousAddress).toBeUndefined()
      expect(store.isAuthenticated).toBe(false)
    })

    it('revertSignIn удаляет новый аккаунт и переключается на прежний', async () => {
      const store = useAuthStore()
      _recoverFromAccount.mockResolvedValueOnce({ keyPair: fakeKeyPair() })
      await store.revertSignIn('PNew', 'PPrev')
      expect(_removeAccount).toHaveBeenCalledWith('PNew')
      expect(_recoverFromAccount).toHaveBeenCalledWith('PPrev')
      expect(store.isUserAuthenticated).toBe(true)
    })

    it('discardRegistration без прежней сессии → аккаунт снят, состояние «не авторизован»', async () => {
      const { clearPendingRegistrationFor } = await import('../storage')
      const store = useAuthStore()
      await store.discardRegistration('PNew', null)
      expect(clearPendingRegistrationFor).toHaveBeenCalledWith('PNew')
      expect(_removeAccount).toHaveBeenCalledWith('PNew')
      expect(store.isAuthenticated).toBe(false)
      expect(store.authState).toBe('unauthenticated')
    })
  })

  // ── V8: брошенная регистрация на буте ───────────────────────────────────
  describe('restoreSession — брошенная регистрация (V8)', () => {
    it('снимает только аккаунт брошенной регистрации и поднимает оставшийся', async () => {
      const { loadAccountsList, clearAllUserData } = await import('../storage')
      _peekPendingRegistration.mockReturnValueOnce({
        nickname: 'b',
        address: 'PNew',
        step: 1,
        timestamp: 1,
      })
      ;(loadAccountsList as any).mockReturnValue({
        success: true,
        data: {
          accounts: [{ address: 'PPrev', encryptedMnemonic: 'x', lastUsed: 1 }],
          currentAccount: 'PPrev',
        },
      })
      _recoverFromAccount.mockResolvedValueOnce({ keyPair: fakeKeyPair() })

      const store = useAuthStore()
      const ok = await store.restoreSession()

      expect(ok).toBe(true)
      expect(_clearPendingRegistration).toHaveBeenCalled()
      expect(_removeAccount).toHaveBeenCalledWith('PNew')
      expect(clearAllUserData).not.toHaveBeenCalled()
      expect(_recoverFromAccount).toHaveBeenCalledWith('PPrev')
      ;(loadAccountsList as any).mockReturnValue({ success: false })
    })

    it('если других аккаунтов нет — чистит всё и остаётся «не авторизован»', async () => {
      const { loadAccountsList, clearAllUserData } = await import('../storage')
      _peekPendingRegistration.mockReturnValueOnce({
        nickname: 'b',
        address: 'PNew',
        step: 1,
        timestamp: 1,
      })
      // Так loadAccountsList отвечает, когда списка нет вовсе.
      ;(loadAccountsList as any).mockReturnValueOnce({
        success: true,
        data: { accounts: [], currentAccount: null },
      })
      const store = useAuthStore()
      const ok = await store.restoreSession()
      expect(ok).toBe(false)
      expect(_removeAccount).toHaveBeenCalledWith('PNew')
      expect(clearAllUserData).toHaveBeenCalled()
      expect(store.authState).toBe('unauthenticated')
    })

    it('step ≥ 2 (free/balance уже запрошен) ничего не снимает', async () => {
      const { clearAllUserData } = await import('../storage')
      _peekPendingRegistration.mockReturnValueOnce({
        nickname: 'b',
        address: 'PNew',
        step: 2,
        timestamp: 1,
      })
      const store = useAuthStore()
      await store.restoreSession()
      expect(_removeAccount).not.toHaveBeenCalled()
      expect(clearAllUserData).not.toHaveBeenCalled()
    })
  })
})
