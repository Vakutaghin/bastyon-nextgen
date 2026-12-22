import { useAuthStore } from '@/blockchain/store/auth-store'
import { watch, type Ref } from 'vue'
import { appToast } from '@/services/toast/app-toast'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useMessengerStore } from '../store'
import type { UserProfile } from '@/types/rpc-responses/user-get'
export function useProfileChatLink(profile: Readonly<Ref<UserProfile | null>>) {
  const route = useRoute()
  const router = useRouter()
  const { t } = useI18n()
  const authStore = useAuthStore()
  // Прямая ссылка на чат открывает диалог или форму приглашения.
  // Отправка по-прежнему требует действия в мессенджере.
  watch(
    [profile, () => route.query.chat, () => authStore.isUserAuthenticated],
    async ([person, chat, ready]) => {
      if (chat !== '1' || !ready || !person?.address || person.address !== route.params.userName)
        return
      const me = authStore.getUserAddress
      if (!me || me === person.address) return
      const failure = await router.replace({
        query: { ...route.query, chat: undefined },
        hash: route.hash,
      })
      if (failure || route.params.userName !== person.address || me !== authStore.getUserAddress)
        return
      try {
        await useMessengerStore().openInviteWithAddress(person.address, person)
      } catch {
        appToast.error({ message: t('messenger.startChatFailed') })
      }
    },
    { immediate: true }
  )
}
