import styled from 'vue3-styled-components'
import { noSelect } from '@/styles/chrome-styles'

export const SC_NotificationsWrapper = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 6px;
  border-radius: var(--ui-radius-md);
  transition: background-color var(--transition-fast);
  color: var(--color-text-primary);
  /* Счётчик чуть ниже угла значка. */
  --ui-badge-offset-y: 5px;

  .anticon {
    font-size: 20px;
  }

  &:hover {
    background-color: var(--ui-bg-elevated);
  }
`

export const SC_NotificationsMenu = styled.div`
  ${noSelect}
  background: var(--ui-bg);
  border-radius: var(--ui-radius-md);
  box-shadow:
    0 0 0 1px var(--ui-border),
    var(--ui-shadow-lg);
  padding: 8px;
  min-width: 360px;
  max-width: 440px;
  max-height: min(80vh, var(--ui-floating-available-height, 80vh));
  overflow: hidden;
  display: flex;
  flex-direction: column;

  /* Окно во весь экран телефона: список занимает всю высоту под заголовком. */
  &.sheet {
    min-width: 0;
    max-width: none;
    max-height: none;
    height: 100%;
    border-radius: 0;
    box-shadow: none;
    padding: 0 8px;
  }
`

export const SC_NotificationsHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 6px 12px;
  border-bottom: 1px solid var(--color-bg-hover);
  margin-bottom: 8px;
`

export const SC_NotificationsTitle = styled.div`
  font-weight: 600;
  font-size: 14px;
  color: var(--ui-text-highlighted);
`

export const SC_NotificationsHeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
`

export const SC_ClearAllButton = styled.button`
  font-size: 12px;
  color: var(--color-text-secondary);
  background: none;
  border: none;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: var(--ui-radius-sm);

  &:hover {
    color: var(--ui-text-highlighted);
    background: var(--ui-bg-elevated);
  }
`

export const SC_CloseButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  margin-right: -6px;
  padding: 0;
  border: none;
  border-radius: var(--ui-radius-md);
  background: none;
  color: var(--ui-text-muted);
  font-size: 18px;
  cursor: pointer;

  &:hover,
  &:active {
    color: var(--ui-text-highlighted);
    background: var(--ui-bg-elevated);
  }
`

/** «Все · Комментарии» над списком — как фильтр чатов в мессенджере. */
export const SC_FilterRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 6px 8px;
`

export const SC_FilterChip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 12px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 13px;
  line-height: calc(1.4 * var(--leading-scale));
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);

  &:hover {
    color: var(--color-text-primary);
    background: var(--color-bg-tertiary);
  }

  &[aria-pressed='true'] {
    border-color: var(--ui-primary);
    background: rgb(var(--ui-primary-rgb) / 10%);
    color: var(--ui-primary-text);
  }
`

/** Сколько непрочитанных комментариев. */
export const SC_FilterCount = styled.span`
  min-width: 16px;
  padding: 0 4px;
  border-radius: var(--ui-radius-full);
  background: var(--ui-primary);
  color: var(--ui-text-inverted);
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  text-align: center;
`

export const SC_NotificationsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  /* Докрутили список до конца — страница под ним стоит на месте. */
  overscroll-behavior: contain;
  flex: 1;
  min-height: 0;
  padding-right: 2px;
`

export const SC_ShowMoreButton = styled.button`
  align-self: center;
  margin: 4px 0;
  padding: 6px 14px;
  border: 0;
  border-radius: var(--ui-radius-md);
  background: none;
  color: var(--ui-primary-text);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    background: var(--ui-bg-elevated);
  }
`

export const SC_EmptyMessage = styled.div`
  padding: 24px 16px;
  text-align: center;
  color: var(--ui-text-dimmed);
  font-size: 14px;
`

export const SC_LoaderWrap = styled.div`
  padding: 24px 16px;
  text-align: center;
  color: var(--ui-text-dimmed);
`

export const SC_EnrichingHint = styled.div`
  height: 2px;
  width: 100%;
  background: linear-gradient(90deg, transparent, var(--color-primary-light-50), transparent);
  background-size: 200% 100%;
  animation: nx-pulse 1.2s linear infinite;
  margin-bottom: 4px;

  @keyframes nx-pulse {
    0% {
      background-position: 200% 0;
    }

    100% {
      background-position: -200% 0;
    }
  }
`
