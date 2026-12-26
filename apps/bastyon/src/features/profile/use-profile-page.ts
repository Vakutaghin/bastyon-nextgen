import { computed, ref, watch, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { UserError, userErrorText } from '@/helpers/common/user-error'
import { useDocumentTitle } from '@/composables/use-document-title'
import { fetchAccountSettings } from '@/helpers/api/account-settings'
import { rpcEndpoints } from '@nextgen/pocketnet/network'
import { getByPRCWithAuth, getByPRC } from '@/helpers/api/request'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { withPendingProfileEdit } from '@/blockchain/store/pending-profile-edit'
import { usePinnedPostsStore } from '@/stores/pinned-posts-store'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import type { GetUserAddressResponse } from '@/types/rpc-responses/get-user-address'
import { loadPendingRegistration } from '@/blockchain/storage/pending-registration'
import { useOnline } from '@/composables/use-online'
import { useRoute } from 'vue-router'

interface ProfileWithAccSet extends UserProfile {
  accSet?: unknown
}

export function useProfilePage() {
  const route = useRoute()
  const { t } = useI18n()
  const authStore = useAuthStore()
  let generation = 0
  onScopeDispose(() => {
    generation++
  })
  const pinnedPosts = usePinnedPostsStore()
  const userAddress = ref<string>('')
  const profile = ref<ProfileWithAccSet | null>(null)
  const loading = ref(true)
  const error = ref<string | null>(null)

  // Своя страница профиля: резолвнутый адрес совпадает с адресом текущего аккаунта.
  const isOwnProfile = computed<boolean>(() => {
    const my = authStore.getUserAddress
    return !!my && userAddress.value === my
  })

  // Ник незавершённой регистрации — только если она про текущий аккаунт (V10).
  function readPendingNickname(): string | null {
    const pending = loadPendingRegistration()
    const my = authStore.getUserAddress
    return pending && my && pending.address === my ? pending.nickname || null : null
  }

  async function fetchUserProfile(identifier: string): Promise<void> {
    const request = ++generation
    loading.value = true
    error.value = null
    profile.value = null
    userAddress.value = ''

    try {
      let address = identifier

      // Address у Pocketnet — 33-34 символа. Если короче, считаем что это nickname
      // и резолвим в адрес. Иначе сразу используем как адрес.
      if (identifier.length < 30) {
        const myAddress = authStore.getUserAddress
        const myProfileName = (authStore.getUserProfile as { name?: string } | null)?.name
        const myName = myProfileName || authStore.getCachedAccountName || readPendingNickname()

        if (myAddress && myName && identifier.toLowerCase() === myName.toLowerCase()) {
          // Это наш собственный профиль — берём адрес из store напрямую, без
          // getuseraddress. Иначе свежезарегистрированное имя, ещё не
          // распространившееся по всем нодам, давало бы «Пользователь не найден».
          address = myAddress
        } else {
          const addressResponse = (await getByPRC({
            method: rpcEndpoints.getUserAddress,
            parameters: [identifier],
            options: { auth: false },
          })) as GetUserAddressResponse

          if (
            addressResponse?.data &&
            addressResponse.data.length > 0 &&
            addressResponse.data[0]?.address
          ) {
            address = addressResponse.data[0].address
          } else {
            throw new UserError(t('profile.userNotFound'))
          }
        }
      }

      if (request !== generation) return
      userAddress.value = address

      // Свой профиль: сразу показываем данные из auth-store, а свежие догружаем
      // следом. Снимок сделан при входе: опубликованные потом посты, новые
      // подписчики и репутация в нём не видны, и счётчик постов отставал.
      const myAddress = authStore.getUserAddress
      const myProfile = authStore.getUserProfile
      if (myAddress && address === myAddress) {
        if (myProfile && myProfile.address === address) {
          profile.value = withPendingProfileEdit(
            { ...myProfile, address } as UserProfile,
            'snapshot'
          )
        } else {
          // Регистрация в процессе — собираем заглушку из pending-nickname.
          const pendingNickname = readPendingNickname()
          profile.value = {
            address: myAddress,
            name: pendingNickname || identifier,
            hash: '',
            id: 0,
          }
        }
        void refreshOwnProfile(address, request)
      } else {
        const person = await requestProfile(address, true)
        if (request !== generation) return
        // An empty or mismatched light response is not a loaded profile.
        // Keep the private pending-registration placeholder above for our own account.
        if (!person) throw new UserError(t('profile.loadFailed'))
        profile.value = person
        void loadPublicationCounts(address, request)
      }

      // Догружаем accSet (обложка, кастомные настройки аккаунта). Это опционально —
      // 502/таймаут не должен ронять профиль.
      void loadSettings(address, request)
    } catch (e) {
      if (request !== generation) return
      error.value = userErrorText(e, t('profile.loadFailed'))
    } finally {
      if (request === generation) loading.value = false
    }
  }

  async function loadSettings(address: string, request: number) {
    try {
      const accSet = await fetchAccountSettings(address)
      // Закреплённый пост — тоже из настроек: лента профиля ставит его первым.
      if (request !== generation) return
      pinnedPosts.remember(address, accSet)
      if (profile.value && Object.keys(accSet).length) {
        profile.value = { ...profile.value, accSet }
      }
    } catch (e) {
      console.warn('Failed to load account settings:', e)
    }
  }

  /**
   * Быстрый ответ без списков подписок. Полные счетчики загружаются отдельно.
   */
  async function requestProfile(address: string, light: boolean): Promise<UserProfile | null> {
    const response = (await getByPRCWithAuth({
      method: rpcEndpoints.getUserProfile,
      parameters: light ? [[address], '1'] : [[address]],
      options: { auth: false },
    })) as { data?: UserProfile[] } | UserProfile[]
    // Legacy-формат: массив напрямую вместо { data: [...] }.
    return (
      (Array.isArray(response) ? response : response?.data)?.find(
        (person) => person?.address === address
      ) ?? null
    )
  }

  /**
   * Точное число публикаций — сумма `content` по типам, а он есть только в
   * полном профиле: догружаем его фоном. Не пришёл — остаётся `postcnt`.
   */
  async function loadPublicationCounts(address: string, request: number): Promise<void> {
    try {
      const full = await requestProfile(address, false)
      // Пока шёл запрос, могли открыть другой профиль.
      if (
        full?.content &&
        request === generation &&
        userAddress.value === address &&
        profile.value
      ) {
        profile.value = { ...profile.value, content: full.content }
      }
    } catch (e) {
      console.warn('[profile] publication counts failed', e)
    }
  }

  /** Свежий профиль с ноды — поверх снимка из auth-store (своя страница). */
  async function refreshOwnProfile(address: string, request: number): Promise<void> {
    void loadPublicationCounts(address, request)
    try {
      const fresh = await requestProfile(address, true)
      // Пока шёл запрос, могли открыть другой профиль.
      if (fresh && request === generation && userAddress.value === address && profile.value) {
        // Пока правка профиля не в блоке, нода отдаёт прежние имя и аватар.
        profile.value = { ...profile.value, ...withPendingProfileEdit(fresh) }
      }
    } catch (e) {
      console.warn('[profile] own profile refresh failed', e)
    }
  }

  function onProfileLoaded(newProfile: UserProfile): void {
    // Лента может прислать более свежие поля профиля (subscribers_count и т.п.) —
    // мерджим поверх существующего.
    if (newProfile && newProfile.address === userAddress.value) {
      profile.value = withPendingProfileEdit(
        { ...(profile.value ?? {}), ...newProfile },
        'snapshot'
      )
    }
  }

  // Оптимистичный апдейт после редактирования профиля (edit-profile-modal).
  function onProfileEdited(patch: Partial<UserProfile>): void {
    if (patch) {
      profile.value = { ...(profile.value ?? {}), ...patch } as ProfileWithAccSet
    }
  }

  watch(
    [() => route.params.userName, () => authStore.getUserAddress],
    ([newUserName]) => {
      if (newUserName) fetchUserProfile(newUserName as string)
    },
    { immediate: true }
  )

  // Профиль не загрузился без сети — сеть вернулась, загружаем сами.
  const online = useOnline()
  watch(online, (isOnline) => {
    const name = route.params.userName
    if (isOnline && error.value && !loading.value && name) void fetchUserProfile(name as string)
  })

  useDocumentTitle(
    () => profile.value?.name ?? (route.params.userName as string) ?? t('profile.title')
  )

  const isOwnPendingProfile = computed(
    () => isOwnProfile.value && !!profile.value && !profile.value.id
  )

  return {
    profile,
    userAddress,
    loading,
    error,
    isOwnProfile,
    isOwnPendingProfile,
    onProfileLoaded,
    onProfileEdited,
    retry() {
      const name = route.params.userName
      if (!loading.value && error.value && typeof name === 'string' && name)
        return fetchUserProfile(name)
    },
  }
}
