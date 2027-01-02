import { COLORS } from '@/styles/theme-colors'
import styled from 'vue3-styled-components'

export const SC_Tools = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px;
  align-items: center;

  &.mini,
  &.voice {
    flex: none;
    padding: 0;
  }

  button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    font-size: 0.875rem;
    padding: 8px 12px;
    min-height: 38px;
    background: var(--ui-bg-control, var(--ui-bg-muted));
    color: var(--ui-primary);
    border-radius: var(--ui-radius-md);
    border: none;
  }

  &.mini button {
    padding: 6px;
    min-height: 36px;
    min-width: 34px;
    justify-content: center;
    background: transparent;
  }

  &.voice button {
    font: inherit;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 3px;
    background: transparent;
    padding: 0 2px;
  }

  button:hover {
    background: var(--orbit-soft, var(--ui-bg-elevated));
  }
`
export const SC_Shade = styled.div`
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(10px, var(--safe-top, 0px)) 10px max(10px, var(--safe-bottom, 0px));
  background: ${() => COLORS.OVERLAY_50};
  box-sizing: border-box;
`
export const SC_Panel = styled.section`
  background: var(--ui-bg-panel, var(--ui-bg));
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  color: var(--ui-text);
  font-size: 0.94rem;
  box-sizing: border-box;
  width: min(100%, 30rem);
  max-height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 clamp(12px, 4vw, 22px) 20px;
  outline: none;

  .row,
  .choices,
  button {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .row,
  .choices {
    flex-wrap: wrap;
    margin-block: 8px;
  }

  .rates {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    font-variant-numeric: tabular-nums;
  }

  .rates button {
    padding-inline: 2px;
  }

  .heading {
    position: sticky;
    top: 0;
    background: var(--ui-bg-panel, var(--ui-bg));
    font-size: 1.12rem;
    padding: 12px 0;
    margin: 0;
    justify-content: space-between;
  }

  .transport {
    justify-content: space-between;
    font-size: 0.9rem;
    font-variant-numeric: tabular-nums;
  }

  button,
  input {
    font: inherit;
    box-sizing: border-box;
    border-radius: var(--ui-radius-md);
    padding: 8px 10px;
    min-height: 40px;
    max-width: 100%;
    color: inherit;
    background: var(--ui-bg-control, var(--ui-bg-muted));
    border: 1px solid transparent;
  }

  button {
    justify-content: center;
    cursor: pointer;
    overflow-wrap: anywhere;
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  button:enabled:hover,
  button[aria-pressed='true'],
  button[aria-current] {
    color: var(--ui-primary);
    border-color: currentColor;
  }

  button.primary {
    font-weight: 600;
    color: var(--ui-primary);
  }

  input {
    flex: 1 1 7rem;
    min-width: 0;
    border-color: var(--ui-border);
  }

  h3 {
    font-size: 1rem;
    margin: 18px 0 8px;
  }

  time {
    font-variant-numeric: tabular-nums;
    color: var(--ui-primary);
    flex: none;
  }

  .entries {
    max-height: 12rem;
    overflow: auto;
    overscroll-behavior: contain;
    margin-top: 6px;
  }

  .entries > button,
  .entries .row button:first-child {
    flex: 1;
    min-width: 0;
    justify-content: flex-start;
    text-align: start;
  }

  .entries > button {
    width: 100%;
    margin-bottom: 4px;
  }

  .entries .row {
    flex-wrap: nowrap;
  }

  [role='alert'] {
    color: var(--ui-error, var(--ui-text));
  }
`
