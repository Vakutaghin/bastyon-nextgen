import { COLORS } from '@/styles/theme-colors'
import styled from 'vue3-styled-components'

export const SC_LastCommentsRoot = styled.div`
  display: flex;
  flex-direction: column;
`

export const SC_LastCommentsCaption = styled.div`
  font-weight: 600;
  font-size: 14px;
  color: var(--ui-text-highlighted);
  margin-bottom: 12px;
`

export const SC_LastCommentsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 12px;
`

export const SC_LastCommentItem = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-start;
  cursor: pointer;
  padding: 8px 0;
  border-bottom: 1px solid var(--ui-border);

  &:last-child {
    border-bottom: 0;
  }

  &:hover {
    opacity: 0.85;
  }
`

export const SC_LastCommentIcons = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`

export const SC_LastCommentAvatar = styled.div`
  width: 28px;
  height: 28px;
  border-radius: 50%;
  overflow: hidden;
  background: var(--ui-bg-elevated);
  display: flex;
  align-items: center;
  justify-content: center;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
`

export const SC_LastCommentLetter = styled.span`
  color: var(--ui-text-muted);
  font-weight: 500;
  font-size: 12px;
`

export const SC_LastCommentArrow = styled.i`
  font-size: 10px;
  color: var(--color-text-muted);
  flex-shrink: 0;
`

export const SC_LastCommentContent = styled.div`
  flex: 1;
  min-width: 0;
  font-size: 14px;
  line-height: calc(1.4 * var(--leading-scale));
  color: var(--color-text-primary);
  /* Длинные ссылки без пробелов иначе вылезали за край колонки. */
  overflow-wrap: anywhere;
`

export const SC_LastCommentNames = styled.span`
  font-weight: 500;
  color: var(--ui-text-highlighted);
`

export const SC_LastCommentMessage = styled.span`
  color: var(--color-text-dark);
`

export const SC_LastCommentsLoading = styled.div`
  .loading-icon {
    font-size: 24px;
    color: ${() => COLORS.PRIMARY};
  }
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px 0;
  color: var(--color-text-hint);
  font-size: 14px;
`

export const SC_LastCommentsEmpty = styled.div`
  padding: 16px 0;
  color: var(--color-text-hint);
  font-size: 14px;
`
