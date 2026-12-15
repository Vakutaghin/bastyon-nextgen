import styled from 'vue3-styled-components'
import { SHELL, Z_INDEX } from '@/styles/design-tokens'

export const SC_Links = styled.nav`
  color: var(--orbit-ink);
  font-size: var(--orbit-font-sm);

  > div + div,
  footer {
    border-top: 1px solid var(--ui-border);
    margin-top: 10px;
    padding-top: 10px;
  }

  button {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: var(--orbit-target);
    border: 0;
    background: transparent;
    padding: 6px 11px;
    border-radius: var(--ui-radius-full);
    cursor: pointer;
    font-weight: 510;
    width: 100%;
    text-align: start;
    overflow-wrap: anywhere;
  }

  button:hover {
    background: var(--ui-bg-control);
    color: var(--ui-primary);
  }

  button[aria-current] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  svg,
  img {
    flex: none;
  }

  b {
    margin-left: auto;
  }

  &[data-slim] button {
    justify-content: center;
  }

  footer {
    color: var(--ui-text-muted);
  }

  small {
    display: block;
    margin: 0 10px 8px;
  }
`
export const SC_Shortcuts = styled.nav`
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  height: calc(var(--bottom) + var(--safe-bottom));
  background: var(--ui-bg-panel);
  z-index: ${() => Z_INDEX.DROPDOWN - 1};
  display: flex;
  padding: 0 var(--safe-right) var(--safe-bottom) var(--safe-left);
  border-top: 1px solid var(--ui-border);

  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex: 1;
    min-width: 0;
    min-height: var(--orbit-target);
    position: relative;
    border: 0;
    background: transparent;
    color: var(--ui-text-muted);
    padding: 0 2px;
    gap: 3px;
    cursor: pointer;
    font-size: 0.6875rem;
  }

  span {
    max-width: 100%;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }

  button[aria-current] {
    color: var(--ui-primary);
    font-weight: 650;
  }

  ${() => SHELL.RAIL} & {
    top: var(--top);
    right: auto;
    height: auto;
    width: calc(var(--rail) + var(--safe-left));
    flex-direction: column;
    overflow: auto;
    padding-right: 0;
    border-top: 0;
  }

  ${() => SHELL.COMPACT}[data-keyboard='open'] & {
    display: none;
  }
`

export const SC_Badge = styled.b`
  position: absolute;
  top: 2px;
  left: 55%;
  background: var(--orbit-cta);
  color: var(--orbit-white);
  padding: 1px 4px;
  border-radius: var(--ui-radius-full);
  font-size: 0.65rem;
  min-width: 16px;
`
