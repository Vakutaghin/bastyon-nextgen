import { VIEWPORT_HEIGHTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'
import { SC_UserStats } from '@/b-components/profile/profile-sidebar/styled'

export const SC_ChatRoomContainer = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;

  @media (max-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
    html[data-keyboard='open'] & {
      --chat-input-max-height: max(42px, 28vh);
      justify-content: flex-end;
    }
  }

  &[data-drag='true'] {
    outline: 2px dashed var(--ui-primary);
    outline-offset: -4px;
    background: rgb(var(--ui-primary-rgb) / 6%);
  }
`

export const SC_PartnerStats = styled(SC_UserStats)`
  justify-content: center;
  gap: 16px;
`

export const SC_InviteBody = styled.div`
  flex: 1;
  min-height: 0;
  overflow-y: auto;
`

export const SC_FirstMessageHint = styled.div`
  padding: 16px 20px;
  color: var(--ui-text-muted);
  font-size: 13px;
  line-height: calc(1.45 * var(--leading-scale));
  text-align: center;
`

export const SC_PartnerHeader = styled.div`
  padding: 16px 20px 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
`

export const SC_PartnerAvatar = styled.div`
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--ui-border);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .avatar-fallback {
    font-size: 18px;
    font-weight: 500;
    color: var(--color-slate);
    user-select: none;
  }
`

export const SC_PartnerName = styled.div`
  font-weight: 600;
  font-size: 16px;
  color: var(--ui-text-highlighted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`

export const SC_PartnerInfoCard = styled.div`
  margin: 16px auto 12px;
  padding: 16px 16px 6px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  max-width: 380px;
  box-sizing: border-box;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  background: var(--color-bg-primary);
  box-shadow: var(--shadow-sm);
`

export const SC_ChatRoomLoader = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--ui-text-dimmed);
  font-size: 14px;
`

export const SC_ChatRoomSpinner = styled.span`
  display: inline-block;
  width: 32px;
  height: 32px;
  border: 3px solid var(--ui-border);
  border-top-color: var(--color-text-secondary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite; /* @keyframes spin — глобально в style.css */
`

export const SC_ChatRoomLoaderText = styled.span`
  margin: 0;
`

export const SC_ChatRoomEmptyHint = styled.div`
  html[data-keyboard='open'] & {
    display: none;
  }
  padding: 12px 16px;
  color: var(--ui-text-dimmed);
  font-size: 14px;
  line-height: calc(1.4 * var(--leading-scale));
  flex-shrink: 0;
`

export const SC_TypingIndicator = styled.div`
  padding: 2px 16px 6px;
  color: var(--ui-text-dimmed);
  font-size: 12px;
  font-style: italic;
  flex-shrink: 0;
`

export const SC_ReplyBanner = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  background-color: var(--color-bg-light);
  border-top: 1px solid var(--ui-border);
`

export const SC_ReplyBannerBar = styled.div`
  width: 3px;
  align-self: stretch;
  border-radius: var(--ui-radius-xs);
  background: var(--ui-primary);
  flex-shrink: 0;
`

export const SC_ReplyBannerBody = styled.div`
  flex: 1;
  min-width: 0;
`

export const SC_ReplyBannerTitle = styled.div`
  font-size: 12px;
  font-weight: 500;
  color: var(--ui-primary);
`

export const SC_ReplyBannerText = styled.div`
  font-size: 12px;
  color: var(--color-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`

export const SC_ReplyBannerClose = styled.button`
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 20px;
  line-height: 1;
  color: var(--color-text-secondary);
  padding: 0 4px;
  flex-shrink: 0;

  &:hover {
    color: var(--color-text-primary);
  }
`

// Баннер «ключи собеседника изменились» (TOFU, аудит P3-3).
export const SC_KeyChangedBanner = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: var(--color-danger-bg-soft);
  border-bottom: 1px solid var(--color-danger);
  flex-shrink: 0;
`

export const SC_KeyChangedText = styled.span`
  flex: 1;
  font-size: 12px;
  line-height: calc(1.35 * var(--leading-scale));
  color: var(--color-danger-deep);
`

export const SC_KeyChangedAccept = styled.button`
  flex-shrink: 0;
  background: none;
  border: 1px solid var(--color-danger);
  border-radius: var(--ui-radius-md);
  padding: 4px 10px;
  font-size: 12px;
  color: var(--color-danger-deep);
  cursor: pointer;

  &:hover {
    background: var(--color-danger);
    color: var(--ui-text-inverted);
  }
`

/** Кого упомянуть: над полосой ввода, по её ширине (mention-picker, v-anchored). */
export const SC_MentionList = styled.div`
  position: absolute;
  box-sizing: border-box;
  width: calc(100% - 16px);
  display: flex;
  flex-direction: column;
  max-height: min(240px, 40vh, var(--ui-floating-available-height, 240px));
  overflow-y: auto;
  padding: 4px 0;
  background: var(--color-bg-primary);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--shadow-lg);
  z-index: 1000;
`

export const SC_MentionOption = styled.button`
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 6px 12px;
  border: none;
  background: none;
  color: var(--ui-text);
  font-size: 14px;
  text-align: left;
  cursor: pointer;

  .name {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &:hover,
  &.active {
    background: var(--ui-bg-elevated);
  }
`

export const SC_BlockOptions = styled.div`
  display: grid;
  gap: 16px;
  padding-block: 12px;

  .ui-radio-group {
    display: grid;
    gap: 8px;
  }

  p {
    margin: 0;
    color: var(--ui-text-muted);
  }
`

export * from './composer.styled'
export * from './search.styled'
