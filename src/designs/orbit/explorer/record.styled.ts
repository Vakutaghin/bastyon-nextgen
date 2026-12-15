import styled from 'vue3-styled-components'
export const SC_Transaction = styled.div`
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
  font-variant-numeric: tabular-nums;

  overflow-wrap: anywhere;

  a {
    color: var(--ui-primary);
  }

  .line,
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .record,
  pre {
    display: grid;
    padding: 12px;
    margin: 6px 0;
    gap: 6px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-size: var(--orbit-font-sm);
  }

  summary {
    cursor: pointer;
    font-weight: 600;
  }

  small {
    color: var(--ui-text-muted);
  }
`
