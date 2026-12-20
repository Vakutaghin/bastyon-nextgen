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
  --inset: 8px;
  position: fixed;
  bottom: calc(var(--inset) + var(--safe-bottom));
  left: calc(var(--inset) + var(--safe-left));
  right: calc(var(--inset) + var(--safe-right));
  height: calc(var(--bottom) - var(--inset));
  max-width: 32rem;
  margin-inline: auto;
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-floating-shadow);
  z-index: ${() => Z_INDEX.DROPDOWN - 1};
  display: flex;
  padding: 5px;
  gap: 2px;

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
    border-radius: var(--orbit-nav-radius);
    background: transparent;
    color: var(--ui-text-muted);
    padding: 0 2px;
    gap: 3px;
    cursor: pointer;
    font-size: 0.6875rem;
    font-weight: 540;
    line-height: 1.2;
  }

  span {
    max-width: 100%;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }

  @media (hover: hover) {
    button:hover {
      color: var(--ui-primary);
      background: var(--ui-bg-control);
    }
  }

  button[aria-current] {
    color: var(--orbit-white);
    background: var(--orbit-cta);
    font-weight: 650;
  }

  button b {
    top: 0;
    left: calc(50% + 4px);
    border: 2px solid var(--ui-bg-panel);
    line-height: 1.15;
    padding-inline: 3px;
    min-width: 19px;
  }

  button[aria-current] b {
    background: var(--ui-bg-panel);
    color: var(--ui-primary);
  }

  ${() => SHELL.RAIL} & {
    top: calc(var(--top) + var(--inset));
    left: calc(4px + var(--safe-left));
    right: auto;
    height: auto;
    width: var(--rail);
    flex-direction: column;
    overflow: auto;
    padding-inline: 3px;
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
  white-space: nowrap;
  text-align: center;
`
