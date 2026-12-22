import styled from 'vue3-styled-components'

export const SC_PayoutHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
`

export const SC_PayoutSummary = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 10px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--ui-text-toned);

  > * {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px;
    background: var(--ui-bg-elevated);
    border-radius: var(--ui-radius-lg);
    overflow-wrap: anywhere;
  }

  strong {
    font-size: 20px;
  }
`

export const SC_PayoutList = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  font-size: 14px;
  font-variant-numeric: tabular-nums;

  a {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 16px;
    padding: 12px 4px;
    border-top: 1px solid var(--ui-border);
    color: var(--ui-text-highlighted);
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  a:hover {
    background: var(--ui-bg-elevated);
  }

  small {
    display: block;
    margin-top: 4px;
    color: var(--ui-text-muted);
  }

  strong {
    color: var(--ui-success-deep);
  }
`
