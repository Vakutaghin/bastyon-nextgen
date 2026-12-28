import styled from 'vue3-styled-components'
import { VIEWPORT_HEIGHTS, Z_INDEX } from '@/styles/design-tokens'

export const SC_Tooltip = styled.div`
  padding: 9px 14px;
  background: var(--ui-text);
  color: var(--ui-bg-panel);
  border-radius: var(--ui-radius-md);
  box-shadow: var(--orbit-floating-shadow);
  overflow-wrap: anywhere;
  font-size: var(--orbit-font-sm);
  max-width: min(18rem, var(--ui-floating-available-width, 90vw));
`

export const SC_Menu = styled.div`
  padding: 8px;
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-md);
  box-shadow: var(--orbit-floating-shadow);
  width: max-content;
  max-width: min(22rem, var(--ui-floating-available-width, 90vw));
  max-height: var(--ui-floating-available-height, 80vh);
  overflow: auto;
  overscroll-behavior: contain;

  button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 18px;
    justify-content: space-between;
    min-height: var(--orbit-target);
    text-align: start;
    overflow-wrap: anywhere;
    border: 0;
    padding: 8px 14px;
    border-radius: var(--ui-radius-md);
    cursor: pointer;
    background: transparent;
    scroll-margin-block: 6px;
  }

  button:enabled:hover,
  button:focus {
    background: var(--ui-bg-control);
  }

  button[aria-checked='true'] {
    color: var(--ui-primary);
    font-weight: 620;
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
`

export const SC_Backdrop = styled.div`
  position: fixed;
  inset: 0;

  &[data-placement='top'] {
    align-items: start;
    padding-top: max(var(--safe-top), min(10vh, 84px));
  }

  /* WebKit can keep the old grid offset after the form grows. */
  &[data-placement='form'],
  &[data-placement='editor'],
  &[data-placement='cover'] {
    display: flex;
    justify-content: center;
    align-items: center;
  }

  &[data-placement='cover'] > section {
    height: min(100%, 45rem);
  }

  &[data-placement='editor'] > section {
    width: min(100%, 42rem);
    min-width: 0;
    overflow-x: hidden;

    > div {
      min-width: 0;
    }

    > header,
    > header h2 {
      min-width: 0;
    }

    @media (min-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
      grid-template-rows: auto minmax(0, 1fr);

      > div {
        overflow-x: hidden;
        scroll-padding-bottom: 4rem;
      }
    }
  }

  &[data-placement='reader'] > section {
    width: min(100%, 52rem);
  }

  &[data-placement='left'] > section,
  &[data-placement='right'] > section {
    width: min(100%, 23rem);
    height: 100%;
  }

  &[data-placement='left'] {
    justify-items: start;
  }

  &[data-placement='right'] {
    justify-items: end;
  }
  background: var(--orbit-scrim);
  display: grid;
  place-items: center;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  padding: max(12px, var(--safe-top)) max(12px, var(--safe-right)) max(12px, var(--safe-bottom))
    max(12px, var(--safe-left));
  overscroll-behavior: contain;
`

export const SC_Dialog = styled.section`
  display: grid;
  width: min(100%, 28rem);
  max-height: 100%;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-floating-shadow);
  padding: var(--orbit-space);
  overflow: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
  gap: 14px;

  > header,
  > footer {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }

  > header [data-help-link] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: var(--orbit-target);
    min-height: var(--orbit-target);
    margin-inline-start: auto;
    color: var(--ui-primary);
  }

  > footer {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  > div {
    overflow: auto;
    padding: 6px;
    margin: -6px;
  }

  @media (max-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
    grid-template-rows: auto auto auto;

    > div {
      overflow: visible;
    }
  }

  h2 {
    margin: 0;
    font-size: var(--orbit-font-title);
    letter-spacing: -0.03em;
  }
`

export const SC_Toasts = styled.div`
  position: fixed;
  top: calc(var(--safe-top) + var(--orbit-header-height) + 8px);
  right: calc(var(--safe-right) + 12px);
  width: min(23rem, calc(100% - 24px));
  display: grid;
  gap: 8px;
  z-index: ${() => Z_INDEX.TOAST};
  pointer-events: none;

  > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px 10px 18px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-panel);
    color: var(--ui-text);
    border-left: 4px solid var(--ui-primary);
    box-shadow: var(--orbit-floating-shadow);
    overflow-wrap: anywhere;
    pointer-events: auto;
  }

  > div > button:first-child {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: 0;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  > div[data-kind='error'] {
    border-color: var(--orbit-error);
  }

  small {
    display: block;
    color: var(--ui-text-muted);
  }
`
