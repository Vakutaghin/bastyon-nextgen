import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { resolveImageUrl } from '@/helpers/common/url-transformer'
import { shortAddress } from '@/services/user-names'
import { useMessengerStore } from '@/features/messenger/store'
import { useMessengerScreenStore } from '@/features/messenger/store/messenger-screen-store'
import { MARK_RULES, SCREEN_MARKS, type PersonRule } from '@/features/messenger/lib/chat-screen'
import { resolvePerson } from '@/features/messenger/lib/resolve-person'

export function useChatRules() {
  const PERSON_RULES: PersonRule[] = ['hide', 'show']
  /** Порог — в пределах, какие бывают у репутации в сети. */
  const BELOW_MIN = -1000
  const BELOW_MAX = 100_000

  const { t } = useI18n()
  const messenger = useMessengerStore()
  const screen = useMessengerScreenStore()

  function onBelow(e: Event): void {
    const input = e.target as HTMLInputElement
    const value = Math.round(Number(input.value))
    if (!Number.isFinite(value) || input.value === '') {
      input.value = String(screen.prefs.reputation.below)
      return
    }
    const below = Math.min(BELOW_MAX, Math.max(BELOW_MIN, value))
    input.value = String(below)
    screen.setReputation(screen.prefs.reputation.on, below)
  }

  interface PersonRow {
    address: string
    name: string
    avatar?: string
    rule: PersonRule
  }

  /** Сначала скрытые, потом «всегда видны»; внутри — по нику. */
  const people = computed<PersonRow[]>(() =>
    Object.entries(screen.prefs.people)
      .map(([address, p]) => {
        const profile = messenger.userProfiles[address]
        const image = typeof profile?.i === 'string' ? profile.i : undefined
        return {
          address,
          name: profile?.name || p.name || shortAddress(address),
          avatar: resolveImageUrl(image),
          rule: p.rule,
        }
      })
      .sort((a, b) =>
        a.rule === b.rule ? a.name.localeCompare(b.name) : a.rule === 'hide' ? -1 : 1
      )
  )

  // Аватары и свежие ники людей из списка.
  watch(
    () => Object.keys(screen.prefs.people),
    (addresses) => {
      const missing = addresses.filter((a) => !messenger.userProfiles[a])
      if (missing.length) void messenger.fetchProfiles(missing)
    },
    { immediate: true }
  )

  const nick = ref('')
  const adding = ref(false)
  const addError = ref('')

  async function onAdd(): Promise<void> {
    const value = nick.value.trim()
    if (!value || adding.value) return
    const owner = screen.owner
    adding.value = true
    addError.value = ''
    try {
      const address = await resolvePerson(value)
      if (owner !== screen.owner) return
      if (!address) {
        addError.value = t('settings.chats.screenNotFound', { name: value })
        return
      }
      if (address === screen.owner) {
        addError.value = t('settings.chats.screenSelf')
        return
      }
      await messenger.fetchProfiles([address])
      if (owner !== screen.owner) return
      const name = messenger.userProfiles[address]?.name || value.replace(/^@/, '')
      screen.setPerson(address, 'hide', name)
      nick.value = ''
    } catch {
      addError.value = t('settings.chats.screenAddFailed')
    } finally {
      adding.value = false
    }
  }

  return {
    t,
    screen,
    messenger,
    MARK_RULES,
    SCREEN_MARKS,
    PERSON_RULES,
    people,
    onBelow,
    nick,
    adding,
    addError,
    onAdd,
  }
}
