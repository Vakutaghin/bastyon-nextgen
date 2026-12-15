import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_TableTools = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--ui-border);
`

export const SC_TableSearch = styled.input`
  flex: 1;
  min-width: 200px;
  padding: 7px 10px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  background: var(--ui-bg);
  color: var(--ui-text-highlighted);
  font-size: 14px;

  &:focus {
    outline: 2px solid var(--ui-primary);
    outline-offset: -1px;
  }
`

export const SC_Chip = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-full);
  background: var(--ui-bg);
  color: var(--ui-text-highlighted);
  font-size: 13px;
  cursor: pointer;

  &.active {
    border-color: var(--ui-primary);
    color: var(--ui-primary);
  }
`

export const SC_TableScroll = styled.div`
  overflow-x: auto;
`

export const SC_Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;

  & th {
    position: sticky;
    top: 0;
    padding: 8px 12px;
    background: var(--ui-bg);
    border-bottom: 1px solid var(--ui-border);
    color: var(--ui-text-muted);
    font-size: 12px;
    font-weight: 500;
    text-align: left;
    white-space: nowrap;
  }

  & th button {
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  & th button:hover,
  & th.sorted button {
    color: var(--ui-text-highlighted);
  }

  & td {
    padding: 8px 12px;
    border-bottom: 1px solid var(--ui-border);
    color: var(--ui-text-highlighted);
    white-space: nowrap;
  }

  & tr.clickable {
    cursor: pointer;
  }

  & tr.clickable:hover td,
  & tr.active td {
    background: var(--ui-bg-elevated);
  }

  & td.num,
  & th.num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  & td.mono {
    font-family: var(--font-mono, ui-monospace, monospace);
  }

  & td.muted {
    color: var(--ui-text-muted);
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    & .hide-mobile {
      display: none;
    }
  }
`

export const SC_Tag = styled('span', { color: String })`
  display: inline-flex;
  align-items: center;
  gap: 5px;

  &::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: ${(p) => p.color ?? ''};
  }
`

export const SC_TableFooter = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 20px;
  font-size: 13px;
  color: var(--ui-text-muted);
`
