import { preventReloadWhile } from '@/features/navigation/reload-guard'
import { ref, computed, watch, onScopeDispose } from 'vue'
import { useI18n } from 'vue-i18n'
import { userErrorText } from '@/helpers/common/user-error'
import { profileDraftBytesRemaining } from '@/blockchain/core/actions/user-info-action'
import { appToast } from '@/services/toast/app-toast'
import { useProfileStore } from '@/blockchain/store/profile-store'
import { useAuthStore } from '@/blockchain/store/auth-store'
import { holdProfileEdit } from '@/blockchain/store/pending-profile-edit'
import { useProfileAvatar } from './use-profile-avatar'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import { safeDecode } from '@/helpers/content/safe-decode'
import { validateProfileNickname } from '@/helpers/profile/nickname-validation'
import { isNicknameTaken } from '@/helpers/profile/nickname-owner'
import {
  DONATION_CURRENCIES,
  donationCurrencyLabel,
  isValidDonationAddress,
  parseDonationAddresses,
  type DonationAddress,
} from '@/helpers/profile/donation-addresses'
import { LOCALE_NAMES, SUPPORTED_LOCALES } from '@/i18n'
export const LANGUAGES = SUPPORTED_LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }))

interface EditorProps {
  open: boolean
  profile?: UserProfile | null
}

export function useProfileEditor(
  props: EditorProps,
  close: () => void,
  updated: (patch: Partial<UserProfile>) => void
) {
  const auth = useAuthStore()
  const profileStore = useProfileStore()
  const { image, picking, avatarPreview, pendingAvatar, onFileChange, resetAvatar } =
    useProfileAvatar()
  const saving = ref(false)
  const uploadingAvatar = ref(false)
  let generation = 0
  onScopeDispose(() => {
    generation++
  })
  const { t, locale } = useI18n()

  const name = ref('')
  const about = ref('')
  const site = ref('')
  const language = ref('')
  /** Адреса для пожертвований (поле `b`). */
  const addresses = ref<DonationAddress[]>([])
  const newCurrency = ref<string>(DONATION_CURRENCIES[0]!.value)
  const newAddress = ref('')
  const addressError = ref('')

  const profileFields = computed(() => ({
    name: name.value.trim(),
    about: about.value.trim(),
    site: site.value.trim(),
    language: language.value,
    image: pendingAvatar.value ? '' : image.value,
    addresses: addresses.value,
  }))
  const remaining = computed(() => profileDraftBytesRemaining(profileFields.value))
  // UTF-8 width of a typical letter in the alphabet named in the localized hint.
  const letterBytes: Record<string, number> = { ru: 2, sr: 2, kr: 3, zh: 3 }
  const remainingLetters = computed(() =>
    Math.floor(remaining.value / (letterBytes[locale.value] ?? 1))
  )

  const avatarInitial = computed<string>(() => (name.value.trim()[0] || '?').toUpperCase())

  const filledFrom = ref<UserProfile | null>(null)
  const originalLanguage = ref('')
  const changed = computed(() => {
    const p = filledFrom.value
    return {
      image: image.value !== (p?.i || ''),
      name: name.value.trim() !== (p?.name || '').trim(),
      about: about.value.trim() !== safeDecode(p?.a || '').trim(),
      site: site.value.trim() !== (p?.s || '').trim(),
      language: language.value !== originalLanguage.value,
      addresses: JSON.stringify(addresses.value) !== JSON.stringify(parseDonationAddresses(p?.b)),
    }
  })
  const hasChanges = computed(() => Object.values(changed.value).some(Boolean))
  preventReloadWhile(
    () =>
      saving.value ||
      uploadingAvatar.value ||
      (props.open &&
        (picking.value || !!pendingAvatar.value || hasChanges.value || !!newAddress.value))
  )

  // userInfo заменяет профиль целиком. При поздней загрузке заполняем
  // нетронутые поля, иначе правка описания может стереть сайт или кошельки.
  function fillFromProfile(reset = false): void {
    const keep = reset ? null : changed.value
    const p = props.profile
    filledFrom.value = p ?? null
    if (!keep?.name) name.value = p?.name || ''
    // r содержит адрес реферера. Описание хранится только в a.
    if (!keep?.about) about.value = safeDecode(p?.a || '')
    if (!keep?.site) site.value = p?.s || ''
    originalLanguage.value = p?.l || String(locale.value)
    if (!keep?.language) language.value = originalLanguage.value
    if (reset || (!picking.value && !keep?.image)) resetAvatar(p?.i)
    if (!keep?.addresses) addresses.value = parseDonationAddresses(p?.b)
    if (reset) {
      newCurrency.value = DONATION_CURRENCIES[0]!.value
      newAddress.value = ''
      addressError.value = ''
    }
  }

  watch([newAddress, newCurrency], () => {
    addressError.value = ''
  })
  function addAddress(): void {
    const address = newAddress.value.trim()
    if (!address) return
    if (!isValidDonationAddress(newCurrency.value, address)) {
      addressError.value = t('editProfile.errAddressInvalid', {
        currency: donationCurrencyLabel(newCurrency.value),
      })
      return
    }
    if (addresses.value.some((a) => a.currency === newCurrency.value && a.address === address)) {
      addressError.value = t('editProfile.errAddressDuplicate')
      return
    }
    addresses.value = [...addresses.value, { currency: newCurrency.value, address }]
    newAddress.value = ''
    addressError.value = ''
  }

  function removeAddress(index: number): void {
    addresses.value = addresses.value.filter((_, i) => i !== index)
  }

  watch(
    () => props.open,
    (open) => {
      generation++
      saving.value = false
      uploadingAvatar.value = false
      if (open) fillFromProfile(true)
      else resetAvatar()
    },
    { immediate: true }
  )

  watch([() => props.profile, () => auth.getUserAddress, () => auth.isUserAuthenticated], () => {
    if (!props.open) return
    if (
      !ownsProfile.value ||
      (filledFrom.value && filledFrom.value.address !== props.profile?.address)
    ) {
      generation++
      close()
      return
    }
    if (!saving.value) fillFromProfile()
  })

  const ownsProfile = computed(
    () =>
      auth.isUserAuthenticated &&
      !!props.profile?.address &&
      auth.getUserAddress === props.profile.address
  )
  const canSave = computed(
    () =>
      ownsProfile.value &&
      !saving.value &&
      !picking.value &&
      hasChanges.value &&
      remaining.value >= 0
  )
  function handleCancel() {
    if (!saving.value) close()
  }

  async function onSave(): Promise<void> {
    const original = props.profile
    const address = original?.address
    if (!address || !canSave.value) return
    const request = generation
    const active = () =>
      request === generation &&
      props.open &&
      ownsProfile.value &&
      address === props.profile?.address
    const trimmedName = name.value.trim()
    const nameError = validateProfileNickname(trimmedName, props.profile?.name)
    if (nameError) {
      appToast.error({ message: nameError })
      return
    }
    saving.value = true
    try {
      if (trimmedName !== props.profile?.name) {
        const taken = await isNicknameTaken(trimmedName, address).catch(() => false)
        if (!active()) return
        if (taken) {
          appToast.error({ message: t('editProfile.errNameTaken') })
          return
        }
      }
      if (pendingAvatar.value) {
        uploadingAvatar.value = true
        try {
          const { uploadImage } = await import('@/services/image-upload-service')
          if (!active()) return
          const url = await uploadImage(image.value)
          if (!active()) return
          resetAvatar(url)
        } catch {
          if (active()) appToast.error({ message: t('editProfile.errAvatarUpload') })
          return
        } finally {
          if (active()) uploadingAvatar.value = false
        }
        // При повторе используем готовый URL и его точную длину.
        if (remaining.value < 0) return
      }

      const { updateUserProfileInfo } =
        await import('@/blockchain/core/actions/profile-update-action')
      if (!active()) return
      const fields = profileFields.value
      const txid = await updateUserProfileInfo(fields)
      const patch: Partial<UserProfile> = {
        name: fields.name,
        a: fields.about,
        s: fields.site,
        l: fields.language,
        i: fields.image,
        b: JSON.stringify(fields.addresses),
      }
      // После отправки пользователь мог уйти со страницы или переключить аккаунт.
      holdProfileEdit(address, txid, patch)
      if (auth.getUserAddress !== address || !auth.isUserAuthenticated) return
      if (profileStore.userProfile?.address === address) profileStore.patchUserProfile(patch)
      if (!auth.userProfile || auth.userProfile.address === address) {
        auth.userProfile = { ...(auth.userProfile ?? original), ...patch }
        auth.userAvatarUrl = fields.image || null
      }
      if (!active()) return
      updated(patch)
      appToast.success({ message: t('editProfile.savedToast') })
      close()
    } catch (e) {
      if (active()) appToast.error({ message: userErrorText(e, t('editProfile.errFailed')) })
    } finally {
      if (request === generation) saving.value = false
    }
  }
  return {
    name,
    about,
    site,
    language,
    hasAvatar: computed(() => !!image.value),
    avatarPreview,
    avatarInitial,
    picking,
    pendingAvatar,
    onFileChange,
    removeAvatar: () => resetAvatar(),
    addresses,
    newCurrency,
    newAddress,
    addressError,
    addAddress,
    removeAddress,
    remaining,
    remainingLetters,
    canSave,
    saving,
    uploadingAvatar,
    handleCancel,
    onSave,
  }
}
