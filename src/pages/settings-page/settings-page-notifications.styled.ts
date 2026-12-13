import styled from 'vue3-styled-components'

export const SC_NotificationsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`

export const SC_NotificationsRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--color-overlay-6);
  font-size: 14px;
  color: var(--ui-text-highlighted);

  &:last-child {
    border-bottom: none;
  }
`

export const SC_NotificationsRowLabel = styled.span`
  small {
    display: block;
    margin-top: 4px;
    color: var(--ui-text-muted);
  }
  flex: 1;
  min-width: 0;
`
