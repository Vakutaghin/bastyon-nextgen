import styled from 'vue3-styled-components'
import { Z_INDEX } from '@/styles/design-tokens'

export const SC_Shade = styled.div`
  position: fixed;
  inset: 0;
  background: var(--orbit-scrim);
  z-index: ${() => Z_INDEX.TOAST};
`
export const SC_Settings = styled.div`
  position: absolute;
  background: var(--ui-bg-panel);
  color: var(--ui-text);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  box-shadow: var(--orbit-floating-shadow);
  padding: 8px;
  width: min(22rem, calc(100vw - 24px));
  max-height: var(--ui-floating-available-height, 80vh);
  overflow: auto;
  overscroll-behavior: contain;
  font-size: var(--orbit-font-sm);
  cursor: default;

  &.inside {
    right: 12px;
    bottom: 70px;
    max-height: calc(100% - 82px);
  }

  &.sheet {
    position: fixed;
    z-index: ${() => Z_INDEX.TOAST + 1};
    bottom: calc(10px + var(--safe-bottom));
    right: 0;
    left: 0;
    margin: auto;
    width: min(32rem, calc(100vw - 20px));
    max-height: 75vh;
  }

  label {
    display: flex;
    justify-content: space-between;
    padding: 12px;
    gap: 8px;
  }

  input {
    min-width: 0;
    accent-color: var(--ui-primary);
  }

  button {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: var(--orbit-target);
    text-align: left;
    overflow-wrap: anywhere;
    padding: 8px 12px;
    cursor: pointer;
    border-radius: var(--ui-radius-md);
    background: transparent;
    border: 0;
    color: inherit;
  }

  button:hover,
  button:focus-visible,
  button[aria-checked='true'] {
    background: var(--ui-bg-control);
    color: var(--ui-primary);
  }

  svg {
    flex: none;
    color: var(--ui-primary);
  }

  b,
  svg:last-child {
    margin-left: auto;
  }

  b + svg:last-child {
    margin-left: 0;
  }

  [role='menuitemradio'][aria-checked='false'] svg {
    visibility: hidden;
  }

  .back {
    font-weight: 650;
    position: sticky;
    top: 0;
    background: var(--ui-bg-panel);
  }

  dl {
    margin: 10px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, auto);
    gap: 12px 8px;
    overflow-wrap: anywhere;
  }

  dt,
  small {
    color: var(--ui-text-muted);
  }

  dd {
    text-align: end;
    margin: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  small {
    display: block;
    padding: 10px;
    border-top: 1px solid var(--ui-border);
  }
`
