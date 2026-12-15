import styled from 'vue3-styled-components'
import { COLORS } from '@/styles/theme-colors'

/** Строка списка как пункт меню Nuxt UI: без рамки, подложка на hover;
 * непрочитанное — лёгкий тинт акцента. */
export const SC_NotificationItem = styled('div', { seen: Boolean })`
  border-radius: var(--ui-radius-md);
  padding: 8px 10px;
  background: ${(p) => (p.seen ? 'transparent' : 'rgb(var(--ui-primary-rgb) / 6%)')};
  border: 0;
  cursor: pointer;
  transition: background-color var(--transition-quick);
  display: flex;
  align-items: stretch;
  gap: 8px;
  position: relative;

  &:hover {
    background: ${(p) =>
      p.seen ? 'rgb(var(--ui-bg-elevated-rgb) / 50%)' : 'rgb(var(--ui-primary-rgb) / 10%)'};
  }
`

export const SC_NotificationItemBody = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
`

export const SC_NotificationItemActions = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: flex-start;
`

export const SC_NotificationItemTrigger = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 4px;
  border: 0;
  background: none;
  border-radius: var(--ui-radius-sm);
  cursor: pointer;
  color: var(--ui-text-dimmed);

  &:hover {
    color: var(--color-text-primary);
    background: var(--color-overlay-6);
  }
`

export const SC_NotificationHead = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
`

/** Бейджи типов — soft-бейджи Nuxt (фон цвет/10, текст цветом). Комментарий
 * синий: зелёный акцент уже у подписки, и два типа сливались. */
const TYPE_COLORS: Record<string, { bg: string; fg: string }> = {
  rating: { bg: COLORS.AMBER_SOFT, fg: COLORS.ORANGE_TEXT },
  like: { bg: COLORS.AMBER_SOFT, fg: COLORS.ORANGE_TEXT },
  comment: { bg: 'rgb(var(--ui-info-rgb) / 10%)', fg: 'var(--ui-info)' },
  subscribe: { bg: COLORS.GREEN_SOFT, fg: COLORS.GREEN_DEEP },
  repost: { bg: COLORS.PURPLE_SOFT, fg: COLORS.PURPLE_DEEP },
  tip: { bg: COLORS.AMBER_SOFT, fg: COLORS.ORANGE_TEXT },
  mention: { bg: COLORS.PINK_SOFT, fg: COLORS.PINK },
  default: { bg: 'var(--ui-bg-elevated)', fg: 'var(--ui-text)' },
}

const colorFor = (variant?: string) => TYPE_COLORS[variant ?? 'default'] ?? TYPE_COLORS.default!

export const SC_NotificationTypePill = styled('div', { variant: String })`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px 3px 6px;
  border-radius: var(--ui-radius-full);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.2px;
  flex-shrink: 0;
  background: ${(p) => colorFor(p.variant).bg};
  color: ${(p) => colorFor(p.variant).fg};
  line-height: 1;

  .anticon {
    font-size: 12px;
  }
`

export const SC_NotificationActor = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`

/** Пока картинка грузится, подложка пульсирует, как скелетон. */
export const SC_NotificationAvatar = styled.div`
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--ui-bg-elevated);
  animation: notification-avatar-pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;

  &.loaded {
    animation: none;
  }

  @keyframes notification-avatar-pulse {
    50% {
      opacity: 0.5;
    }
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
`

/** Инициал без аватарки — как UAvatar у Nuxt: подложка elevated, буква muted. */
export const SC_NotificationAvatarLetter = styled.div`
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--ui-bg-elevated);
  color: var(--ui-text-muted);
  font-weight: 500;
  font-size: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
`

export const SC_NotificationActorText = styled.div`
  min-width: 0;
  font-size: 12px;
  color: var(--ui-text-toned);
  line-height: calc(1.35 * var(--leading-scale));
  word-break: break-word;
`

export const SC_NotificationActorName = styled.span`
  font-weight: 500;
  color: var(--ui-text-highlighted);
  margin-right: 4px;
`

/** Аватар — в профиль. Своей рамки и подложки нет: выглядит как раньше. */
export const SC_ActorAvatarButton = styled.button`
  display: inline-flex;
  flex-shrink: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  cursor: pointer;
`

/** Имя — в профиль, ссылкой. */
export const SC_ActorNameButton = styled.button`
  display: inline;
  margin-right: 4px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 500;
  color: var(--ui-text-highlighted);
  text-align: start;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`

export const SC_NotificationAction = styled.span`
  color: var(--ui-text-toned);
`

export const SC_NotificationItemTime = styled.div`
  font-size: 12px;
  color: var(--ui-text-dimmed);
  white-space: nowrap;
  flex-shrink: 0;
  align-self: flex-start;
  margin-top: 2px;
`

export const SC_NotificationPreview = styled('div', { variant: String })`
  background: var(--color-overlay-3);
  border-left: 3px solid
    ${(p) => {
      switch (p.variant) {
        case 'rating':
        case 'like':
          return COLORS.WARNING_YELLOW
        case 'comment':
          return 'var(--ui-info)'
        case 'repost':
          return COLORS.PURPLE
        default:
          return COLORS.BORDER_DEFAULT
      }
    }};
  border-radius: var(--ui-radius-sm);
  padding: 6px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`

export const SC_RatingValue = styled('div', { positive: Boolean })`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 14px;
  font-weight: 500;
  color: ${(p) => (p.positive ? COLORS.WARNING_HEX : COLORS.BORDER)};
`

export const SC_CommentPreview = styled('div', { expanded: Boolean })`
  font-size: 12px;
  color: var(--color-text-primary);
  line-height: calc(1.45 * var(--leading-scale));
  word-break: break-word;
  white-space: pre-wrap;
  ${(p) =>
    p.expanded
      ? ''
      : `
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  `}
`

export const SC_ExpandToggle = styled.button`
  align-self: flex-start;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  font-size: 12px;
  color: var(--ui-primary-text);

  &:hover {
    text-decoration: underline;
  }
`

export const SC_PostRef = styled.div`
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 12px;
  color: var(--ui-text-toned);
  min-width: 0;
`

export const SC_PostRefLabel = styled.span`
  color: var(--ui-text-dimmed);
  flex-shrink: 0;
`

export const SC_PostRefText = styled.span`
  font-style: italic;
  color: var(--ui-text-toned);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1;
`

/** «Ответить» и «Вы ответили» под комментарием. */
export const SC_ReplyRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
`

export const SC_ReplyButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 4px 12px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-full);
  background: var(--ui-bg);
  color: var(--ui-text-highlighted);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--transition-fast);

  &:hover {
    background: var(--ui-bg-elevated);
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .anticon {
    font-size: 12px;
  }
`

export const SC_AnsweredMark = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--ui-text-muted);

  .anticon {
    color: var(--ui-success);
  }
`

/** Лайк и дизлайк комментария — рядом с «Ответить». */
export const SC_Votes = styled.div`
  display: inline-flex;
  align-items: center;
  gap: 2px;
`

export const SC_VoteButton = styled.button`
  min-height: 28px;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--ui-radius-full);
  background: none;
  color: var(--ui-text-muted);
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
  filter: grayscale(1);
  transition: background-color var(--transition-fast);

  &:hover:not(:disabled) {
    background: var(--ui-bg-elevated);
  }

  &:disabled {
    cursor: default;
  }

  &.voted {
    filter: none;
    color: var(--ui-text-highlighted);
  }
`
