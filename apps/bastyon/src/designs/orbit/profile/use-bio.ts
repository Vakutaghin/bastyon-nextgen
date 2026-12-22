import { computed, ref, shallowRef, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import type { DialogOptions } from '@/services/dialog-types'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import { safeHttpImageUrl } from '@/helpers/common/safe-image-url'
import { getProfileBadges, type ProfileBadgeKey } from '@/helpers/profile/profile-badges'
import { useTorMedia } from '@/composables/use-tor-media'
import { useProfileRelationsActions } from '@/features/profile/use-profile-relations-actions'
import { useProfileShare } from '@/features/profile/use-profile-share'
import { useRelationLists } from '@/features/profile/use-relation-lists'
import { profileCover, profileSite } from '@/features/profile/metadata'
import { useDonateStore } from '@/stores/donate-store'
import { formatDecodedAbout } from '@/features/profile/format-about'
import { safeDecode } from '@/helpers/content/safe-decode'
import { truncateTextKeepingLinks } from '@/helpers/common/truncate-text'
import { useCopyLink } from '../post/content-links'
export function useBio(props: { profile: UserProfile }) {
  const { t } = useI18n()
  const { imageBlocked } = useTorMedia()
  const address = computed(() => props.profile.address)
  const expanded = ref(false)
  const text = computed(() => safeDecode(props.profile.a || ''))
  const preview = computed(() => truncateTextKeepingLinks(text.value, 240))
  const canExpand = computed(() => preview.value !== text.value)
  const about = computed(() => formatDecodedAbout(expanded.value ? text.value : preview.value))
  const avatar = computed(() =>
    imageBlocked.value ? null : safeHttpImageUrl(resolveAvatarUrl(props.profile))
  )
  const cover = computed(() => (imageBlocked.value ? null : profileCover(props.profile)))
  const site = computed(() => profileSite(props.profile))
  const badges = computed(() => getProfileBadges(props.profile))
  const badge = ref<ProfileBadgeKey>()
  const failed = ref(false)
  watch(cover, () => {
    failed.value = false
  })
  const classic = computed(() => '/' + encodeURIComponent(address.value))
  const question = shallowRef<DialogOptions>()
  const actions = useProfileRelationsActions(address, (options) => {
    question.value = options
  })
  const lists = useRelationLists(toRef(props, 'profile'), actions.isOwnProfile)
  const { copy, feedback } = useCopyLink(() => address.value)
  const { canShareToChat, canNativeShare, share } = useProfileShare({
    get address() {
      return address.value
    },
    get name() {
      return props.profile.name
    },
  })
  const menu = computed(() => [
    { id: 'copy', label: t('profile.copyLink') },
    ...(canShareToChat.value ? [{ id: 'chat', label: t('shareToChat.action') }] : []),
    ...(canNativeShare ? [{ id: 'native', label: t('postCard.shareVia') }] : []),
  ])
  function donate() {
    useDonateStore().open({ address: address.value, name: props.profile.name })
  }
  return {
    ...actions,
    ...lists,
    about,
    expanded,
    canExpand,
    avatar,
    cover,
    failed,
    site,
    badges,
    badge,
    classic,
    question,
    copy,
    feedback,
    menu,
    share,
    donate,
  }
}
