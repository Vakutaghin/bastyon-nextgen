import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useUserRelationsStore } from '@/stores'
import { useUserProfiles } from '@/composables/use-user-profile'
import { useRelationActions } from '@/composables/use-relation-actions'
import { resolveAvatarUrl } from '@/helpers/common/avatar-resolver'
import { userName } from '@/services/user-names'
import type { UserProfile } from '@/types/rpc-responses/user-get'
import type { DialogOptions } from '@/services/dialog-types'
import { dialogs } from '@/services/dialogs'
export function useBlacklistTab(ask: (options: DialogOptions) => void = dialogs.confirm) {
  const { t } = useI18n()
  const router = useRouter()
  const relations = useUserRelationsStore()
  // Разблокировка — транзакция: переспрашиваем, как старый клиент.
  const { confirmUnblock } = useRelationActions(ask)

  const blockedAddresses = computed<string[]>(() => Array.from(relations.blocked))

  const { data: profiles } = useUserProfiles(blockedAddresses)

  function avatarFromProfile(p: UserProfile | undefined): string | null {
    // Через resolveAvatarUrl: в профиле лежит голый хеш или ссылка на
    // `pocketnet.app:8092`, и без нормализации картинка не грузится (S58).
    return resolveAvatarUrl(p) ?? null
  }

  const rows = computed(() => {
    const byAddr = new Map<string, UserProfile>()
    if (Array.isArray(profiles.value)) {
      for (const p of profiles.value) if (p?.address) byAddr.set(p.address, p)
    }
    return blockedAddresses.value.map((address) => {
      const p = byAddr.get(address)
      return { address, name: userName(address, p), avatar: avatarFromProfile(p) }
    })
  })

  onMounted(() => {
    void relations.init()
  })

  function goToProfile(address: string): void {
    router.push(`/${address}`)
  }
  return { t, relations, confirmUnblock, rows, goToProfile }
}
