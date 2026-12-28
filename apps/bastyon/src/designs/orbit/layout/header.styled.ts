import styled from 'vue3-styled-components'
import { BREAKPOINTS, Z_INDEX } from '@/styles/design-tokens'

export const SC_Bar = styled.header`
  position: sticky;
  top: 0;
  z-index: ${() => Z_INDEX.DROPDOWN - 1};
  padding: var(--safe-top) calc(var(--gutter) + var(--safe-right)) 0
    calc(var(--gutter) + var(--safe-left));
  background: var(--ui-bg);
  border-bottom: 1px solid var(--ui-border);

  @supports (backdrop-filter: blur(12px)) {
    background: var(--orbit-glass);
    backdrop-filter: blur(22px);
  }

  &:focus-within:has(:focus-visible) {
    transform: none !important;
  }

  > div,
  .tools,
  .history {
    display: flex;
    align-items: center;
  }

  > div {
    max-width: var(--bound);
    height: var(--bar);
    margin: auto;
    gap: 6px;
  }

  .tools {
    margin-left: auto;
    min-width: 0;
    flex: none;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .tools[data-scheduled] {
      flex-shrink: 1;
    }

    .tools[data-scheduled] > button[data-icon] {
      flex: 0 1 var(--orbit-target);
      min-width: 32px;
      padding-inline: 4px;
    }
  }

  .tools > button {
    position: relative;
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    > div {
      gap: 0;
    }
  }
`

export const SC_Brand = styled.button`
  border: 0;
  cursor: pointer;
  padding: 0;
  width: 155px;
  max-width: var(--left);
  flex: 0 1 155px;
  min-width: 44px;
  height: var(--orbit-target);
  background: url('/img/bastyon_logo_black.svg') no-repeat left center / contain;

  html[data-theme='dark'] & {
    background-image: url('/img/bastyon_logo_white.svg');
  }

  @media (min-width: ${() => BREAKPOINTS.DESKTOP}) {
    margin-right: 20px;
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    flex: 0 0 44px;
    background-size: 180px auto;
    background-position: 6px center;
  }
`

export const SC_Search = styled.button`
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--orbit-target);
  min-width: var(--orbit-target);
  max-width: 520px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-full);
  background: var(--ui-bg-panel);
  padding: 0 14px;
  margin-inline: 6px;
  cursor: pointer;
  color: var(--ui-text-muted);
  font-size: var(--orbit-font-sm);

  &:hover {
    border-color: var(--ui-primary);
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  svg {
    flex: none;
  }

  kbd {
    margin-left: auto;
    padding: 2px 9px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  @media (max-width: ${() => BREAKPOINTS.DESKTOP}) {
    kbd {
      display: none;
    }
  }
`
export const SC_Account = styled.button`
  border: 0;
  background: transparent;
  cursor: pointer;
  border-radius: var(--ui-radius-full);
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 4px;
  min-width: var(--orbit-target);
  min-height: var(--orbit-target);
  margin-left: 8px;

  &:hover {
    background: var(--ui-bg-panel);
  }

  b,
  img {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: var(--orbit-white);
    background: var(--orbit-cta);
    object-fit: cover;
  }

  span,
  small {
    display: block;
    text-align: start;
    max-width: 9rem;
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
    font-size: var(--orbit-font-sm);
    font-weight: 620;
  }

  small {
    color: var(--ui-text-muted);
    font-weight: 450;
    font-size: 0.8rem;
  }

  @media (max-width: ${() => BREAKPOINTS.DESKTOP}) {
    margin: 0;

    span,
    > svg {
      display: none;
    }
  }
`
