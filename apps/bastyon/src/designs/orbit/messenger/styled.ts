import styled from 'vue3-styled-components'
import { Z_INDEX, VIEWPORT_HEIGHTS, BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Launcher = styled.button`
  position: fixed;
  z-index: ${() => Z_INDEX.DROPDOWN - 3};
  right: calc(var(--safe-right) + 22px);
  bottom: calc(var(--safe-bottom) + var(--orbit-player-space, 0px) + 20px);
  background: var(--orbit-cta);
  color: var(--orbit-white);
  border-radius: 50%;
  box-shadow: var(--orbit-floating-shadow);
  border: 0;
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  cursor: pointer;

  span {
    position: absolute;
    top: -5px;
    right: -5px;
    background: var(--ui-bg-panel);
    color: var(--ui-primary);
    border-radius: var(--ui-radius-full);
    font-size: var(--orbit-font-sm);
    font-weight: 650;
    padding: 2px 7px;
    box-shadow: var(--orbit-shadow);
  }
`

export const SC_Surface = styled.div`
  position: fixed;
  inset: 0;
  pointer-events: none;
  display: flex;
  align-items: end;
  justify-content: end;
  padding: max(16px, var(--safe-top)) max(20px, var(--safe-right)) max(18px, var(--safe-bottom))
    max(20px, var(--safe-left));
  z-index: ${() => Z_INDEX.STICKY + 2};

  &[data-full='false'] > section > header {
    cursor: grab;
    user-select: none;
    touch-action: none;
  }

  &[data-full='true'] {
    background: var(--ui-bg);
    pointer-events: auto;
    padding: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);

    > section {
      width: 100%;
      height: 100%;
      border-radius: 0;
      border: 0;
    }
  }
`

export const SC_Window = styled.section`
  pointer-events: auto;
  position: relative;

  width: min(100%, 27rem);
  height: min(100%, 42rem);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  border: 1px solid var(--ui-border);
  box-shadow: var(--orbit-floating-shadow);
  outline: none;

  .call-dock {
    max-height: 45%;
    overflow: auto;
  }

  .resize {
    position: absolute;
    touch-action: none;
    background: transparent;
    border: 0;
    left: 0;
    top: 0;
    padding: 0;
  }

  .corner {
    width: 22px;
    height: 22px;
    left: 3px;
    top: 3px;
    cursor: nwse-resize;
    background: linear-gradient(
        135deg,
        transparent 45%,
        var(--ui-text-muted) 46% 51%,
        transparent 52%
      )
      no-repeat center / 12px 12px;
  }

  .width {
    top: 26px;
    bottom: 18px;
    width: 6px;
    cursor: ew-resize;
  }

  .height {
    left: 26px;
    right: 18px;
    height: 6px;
    cursor: ns-resize;
  }

  header,
  .error,
  .body {
    display: flex;
    align-items: center;
  }

  header {
    padding: 10px 10px 8px 20px;
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    > header {
      padding-inline: 4px;

      --summary-gap: 6px;
      --summary-size: 30px;
    }

    > header .symbol {
      display: none;
    }
  }

  h2 {
    font-size: var(--orbit-font-title);
    line-height: 1.2;
    margin: 0;
    flex: 1;
    letter-spacing: -0.03em;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .status,
  .error {
    padding: 6px 16px;
    background: var(--ui-bg-control);
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
    overflow: auto;
    max-height: 25%;
    overflow-wrap: anywhere;
  }

  .error {
    color: var(--orbit-error);
    flex-wrap: wrap;
    max-height: 35%;
    justify-content: space-between;
    gap: 8px;
  }

  .error > span {
    flex: 1 1 320px;
    min-width: 0;
  }

  .error small {
    display: block;
  }

  .body {
    flex: 1;
    min-height: 0;
    align-items: stretch;
  }

  &[data-split='true'] .body > div:first-child {
    flex: 0 0 clamp(22rem, 34%, 28rem);
  }

  .screen {
    position: relative;
  }

  b {
    background: var(--orbit-cta);
    color: var(--orbit-white);
    font-size: 0.75rem;
    font-weight: 650;
    line-height: 1.5;
    min-width: 19px;
    text-align: center;
    padding: 1px 6px;
    border-radius: var(--ui-radius-full);
  }

  .screen b {
    position: absolute;
    pointer-events: none;
    top: -2px;
    right: -2px;
  }

  @media (max-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
    html[data-keyboard='open'] &:focus-within > .status,
    html[data-keyboard='open'] &:focus-within > .error {
      display: none;
    }

    header {
      padding-block: 0;
    }

    h2 {
      font-size: 1rem;
    }
  }
`
export const SC_List = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  overflow: auto;
  overscroll-behavior: contain;

  .search {
    padding: 0 16px;
  }

  .search input::-webkit-search-cancel-button {
    display: none;
  }

  .filters {
    padding: 9px 8px;
    display: grid;
    gap: 4px;
    border-bottom: 1px solid var(--ui-border);
  }

  .filters > div {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .filters button {
    border: 0;
    cursor: pointer;
    border-radius: var(--ui-radius-full);
    background: transparent;
    color: var(--ui-text-muted);
    font-weight: 570;
    padding: 7px 4px;
    flex: 1 0 auto;
    justify-content: center;
    min-height: 36px;
    font-size: var(--orbit-font-sm);
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-wrap: anywhere;
    max-width: 100%;
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    .filters button {
      font-size: 0.8125rem;
      gap: 3px;
    }
  }

  .filters button b {
    white-space: nowrap;
    flex: none;
  }

  .filters button:hover,
  .person:hover {
    background: var(--ui-bg-control);
  }

  .filters button[aria-pressed='true'] {
    color: var(--ui-primary);
    background: var(--orbit-soft);
  }

  .scroll {
    padding: 6px 8px 16px;
    flex: 1;
    overflow: auto;
    min-height: 5rem;
    overscroll-behavior: contain;
  }

  h3,
  p {
    margin: 10px;
    overflow-wrap: anywhere;
    font-size: var(--orbit-font-sm);
  }

  h3 {
    color: var(--ui-primary);
  }

  p,
  .empty {
    color: var(--ui-text-muted);
  }

  .person {
    display: flex;
    border: 0;
    border-radius: var(--ui-radius-md);
    padding: 10px;
    width: 100%;
    text-align: start;
    background: transparent;
    cursor: pointer;
  }

  .empty {
    display: grid;
    justify-items: center;
    text-align: center;
    padding: 25px 15px;
    gap: 10px;
    overflow-wrap: anywhere;
  }

  .empty strong {
    color: var(--ui-text);
  }

  @media (max-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
    .filters {
      display: flex;
      flex-wrap: nowrap;
      overflow: auto;
      padding-block: 4px;
    }

    .filters > div {
      display: contents;
    }

    .filters button {
      white-space: nowrap;
    }
  }
`
export const SC_Preview = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: safe center;
  justify-content: center;
  overflow: auto;
  overscroll-behavior: contain;
  background: radial-gradient(ellipse at top, var(--orbit-glow), transparent 72%), var(--ui-bg);
  padding: var(--orbit-space);

  .hint {
    color: var(--ui-text-muted);
    text-align: center;
    display: grid;
    gap: 20px;
    justify-items: center;
  }

  .hint svg {
    color: var(--ui-primary);
    background: var(--ui-bg-panel);
    border-radius: 50%;
    padding: 20px;
    width: 78px;
    height: 78px;
    box-shadow: var(--orbit-shadow);
  }
`
