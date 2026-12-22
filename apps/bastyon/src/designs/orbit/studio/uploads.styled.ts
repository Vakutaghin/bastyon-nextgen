import styled from 'vue3-styled-components'
import { Z_INDEX } from '@/styles/design-tokens'
export const SC_Queue = styled.aside`
  &.floating {
    position: fixed;
    right: calc(10px + var(--safe-right));
    top: calc(78px + var(--safe-top));
    width: min(26rem, 100% - 20px - var(--safe-left) - var(--safe-right));
    z-index: ${() => Z_INDEX.DROPDOWN - 2};
    box-shadow: var(--orbit-floating-shadow);
  }
  min-width: 0;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  overflow: hidden;
  font-size: var(--orbit-font-sm);

  header,
  li {
    display: flex;
    align-items: center;
    padding: 4px 6px;
    gap: 4px;
  }

  header {
    padding-left: 16px;
    background: var(--ui-bg-control);
    color: var(--ui-primary);
  }

  header strong {
    margin-left: 4px;
    flex: 1;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 32vh;
    overscroll-behavior: contain;
    overflow: auto;
  }

  li + li {
    border-top: 1px solid var(--ui-border);
  }

  li button:first-child {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 5px;
    border: 0;
    background: none;
    padding: 10px;
    text-align: left;
    cursor: pointer;
  }

  li button:first-child:hover {
    color: var(--ui-primary);
  }

  b {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  small {
    overflow-wrap: anywhere;
    color: var(--ui-text-muted);
  }

  .error {
    color: var(--orbit-error);
  }

  progress {
    width: 100%;
    accent-color: var(--ui-primary);
    height: 10px;
  }

  li button[data-variant='soft'] {
    padding-inline: 8px;
    max-width: 43%;
  }

  html[data-keyboard='open'] &.floating {
    display: none;
  }
`
export const SC_Upload = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;

  small {
    color: var(--ui-text-muted);
    line-height: 1.45;
  }

  .error {
    color: var(--orbit-error);
  }

  progress {
    width: 100%;
    accent-color: var(--ui-primary);
  }

  .drop {
    display: grid;
    justify-items: center;
    text-align: center;
    gap: 14px;
    background: var(--ui-bg-control);
    padding: clamp(18px, 5vw, 42px);
    border-radius: var(--ui-radius-lg);
    border: 2px dashed var(--orbit-ring);
  }

  .drop svg {
    color: var(--ui-primary);
  }

  .dragging {
    border-color: var(--ui-primary);
  }

  footer {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
    flex-wrap: wrap;
  }

  section > small {
    padding: 12px;
    text-align: center;
  }

  label textarea {
    margin-top: 6px;
    padding: 10px;
    background: var(--ui-bg-control);
  }
`
