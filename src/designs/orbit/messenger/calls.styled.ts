import styled from 'vue3-styled-components'
import { Z_INDEX } from '@/styles/design-tokens'

export const SC_CallPanel = styled.section`
  margin: auto;
  width: min(100%, 31rem);
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  padding: 8px 10px 8px 16px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;

  &[data-floating='true'] {
    z-index: ${() => Z_INDEX.MESSENGER_FULLSCREEN + 1};
    position: fixed;
    top: calc(var(--safe-top) + min(80px, 15vh));
    left: max(12px, var(--safe-left));
    width: min(23rem, calc(100% - 24px - var(--safe-left) - var(--safe-right)));
    max-height: 70vh;
    overflow: auto;
    box-shadow: var(--orbit-floating-shadow);
  }

  .strip,
  .route,
  .route button {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .route {
    justify-content: space-between;
    flex-wrap: wrap;
  }

  .route button {
    min-height: var(--orbit-target);
    border: 0;
    background: transparent;
    cursor: pointer;
    color: var(--ui-primary);
    font-size: var(--orbit-font-sm);
    font-weight: 600;
    padding: 0 4px;
    text-align: left;
  }

  .peer {
    min-width: 0;
    flex: 1;
  }

  strong {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  p,
  small {
    margin: 4px 0;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  [role='alert'] {
    color: var(--orbit-error);
  }
`

export const SC_Paths = styled.div`
  display: grid;
  gap: 10px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;

  div {
    padding: 12px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  p,
  ol {
    margin: 0 0 6px;
  }

  small {
    display: block;
    color: var(--ui-text-muted);
  }

  select {
    display: block;
    width: 100%;
    color: inherit;
    background: var(--ui-bg-panel);
    border: 1px solid var(--ui-border);
    min-height: var(--orbit-target);
    border-radius: var(--ui-radius-md);
    padding: 8px;
  }
`

export const SC_CallLog = styled.ul`
  list-style: none;
  padding: 0;
  font-variant-numeric: tabular-nums;

  li {
    border-top: 1px solid var(--ui-border);
    padding: 12px 0;
    display: flex;
    gap: 10px;
    align-items: center;
  }

  div {
    flex: 1;
    min-width: 0;
  }

  time {
    display: block;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  .missed {
    color: var(--orbit-error);
  }
`
