import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RouteLocationRaw } from 'vue-router'
import type { PocketPayload } from './parse-pocketnet-payload'
interface PayloadAction {
  label: string
  to: RouteLocationRaw
}

export function usePayloadLinks(p: { payload: PocketPayload | null }) {
  const { t } = useI18n()
  const title = computed((): string => {
    const pl = p.payload
    if (!pl) return ''
    switch (pl.kind) {
      case 'post': {
        const labels: Record<number, string> = {
          200: t('explorerShared.titlePost'),
          201: t('explorerShared.titleVideo'),
          202: t('explorerShared.titleArticle'),
          209: t('explorerShared.titleStream'),
          210: t('explorerShared.titleAudio'),
        }
        return labels[pl.type] ?? t('explorerShared.titleContent')
      }
      case 'comment':
        return t('explorerShared.titleComment')
      case 'comment-edit':
        return t('explorerShared.titleCommentEdit')
      case 'upvote-share':
        return t('explorerShared.titlePostScore')
      case 'c-score':
        return t('explorerShared.titleCommentScore')
      case 'subscribe':
        return pl.isUnsubscribe
          ? t('explorerShared.titleUnsubscribe')
          : pl.isPrivate
            ? t('explorerShared.titleSubscribePrivate')
            : t('explorerShared.titleSubscribe')
      case 'block-user':
        return pl.isUnblock
          ? t('explorerShared.titleUnblockUser')
          : t('explorerShared.titleBlockUser')
      case 'boost':
        return t('explorerShared.titleBoostPost')
      case 'account':
        return pl.isSetting
          ? t('explorerShared.titleProfileChange')
          : t('explorerShared.titleAccountAction')
      default:
        return ''
    }
  })

  const actions = computed<PayloadAction[]>(() => {
    const pl = p.payload
    if (!pl) return []
    const out: PayloadAction[] = []
    const profile = (addr: string, label: string): PayloadAction => ({
      label,
      to: { name: 'profile', params: { userName: addr } },
    })
    switch (pl.kind) {
      case 'post':
        out.push(profile(pl.author, t('explorerShared.openAuthorProfile')))
        break
      case 'comment':
      case 'comment-edit':
        out.push(profile(pl.author, t('explorerShared.openAuthorProfile')))
        break
      case 'upvote-share':
      case 'c-score':
        out.push(profile(pl.voter, t('explorerShared.openVoterProfile')))
        break
      case 'subscribe':
        out.push(
          profile(
            pl.to,
            pl.isUnsubscribe
              ? t('explorerShared.openProfile')
              : t('explorerShared.openAuthorProfile')
          )
        )
        break
      case 'block-user':
        out.push(profile(pl.target, t('explorerShared.openProfile')))
        break
      case 'boost':
        out.push(profile(pl.booster, t('explorerShared.openProfile')))
        break
      case 'account':
        out.push(profile(pl.account, t('explorerShared.openProfile')))
        break
    }
    return out
  })
  return { title, actions }
}
