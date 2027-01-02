import { BREAKPOINTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'

export const SC_Rating = styled.div`
  display: flex;
  align-items: center;
  margin-right: auto;
  flex-wrap: wrap;
  color: var(--ui-primary);

  button {
    border: 0;
    padding: 0;
    min-height: var(--orbit-target);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
  }

  .star {
    display: grid;
    place-items: center;
    width: 26px;
  }

  .star.preview svg {
    fill: currentColor;
    fill-opacity: 0.3;
  }

  .star:disabled {
    width: 19px;
  }

  .count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 0 7px;
    color: var(--ui-text-muted);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .average {
    color: var(--ui-text);
    font-weight: 600;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .count {
      flex-direction: column;
      gap: 0;
      line-height: 1.2;
    }
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    .star:enabled {
      width: 24px;
    }

    .count {
      padding: 0 4px;
    }
  }

  .count:hover {
    color: var(--ui-primary);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .undo {
    padding: 0 8px;
    background: var(--orbit-soft);
    border-radius: var(--ui-radius-full);
  }
`

export const SC_Actions = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  overflow-wrap: anywhere;

  > p {
    margin: 0;
  }

  small {
    color: var(--ui-text-muted);
  }

  [role='alert'] {
    color: var(--orbit-error);
  }

  label,
  .line {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--orbit-target);
    cursor: pointer;
  }

  .line {
    color: inherit;
    text-decoration: none;
    border-bottom: 1px solid var(--ui-border);
  }

  .external {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .external button {
    max-width: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .line:hover {
    color: var(--ui-primary);
  }

  .line span {
    margin-right: auto;
  }

  .line small {
    display: block;
  }

  .chats {
    max-height: 40vh;
    overflow: auto;
    overscroll-behavior: contain;
  }

  button.wallet {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    text-align: left;
    border-radius: var(--ui-radius-md);
    padding: 12px 14px;
  }

  .wallet code {
    display: block;
    margin-top: 4px;
    font-size: var(--orbit-font-sm);
    font-weight: 400;
    color: var(--orbit-ink);
  }

  .presets {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }

  .danger {
    color: var(--orbit-error);
  }

  label:has(:checked) {
    color: var(--ui-primary);
  }

  input[type='checkbox'],
  input[type='radio'],
  progress {
    accent-color: var(--ui-primary);
  }

  input[type='checkbox'],
  input[type='radio'] {
    width: 20px;
    height: 20px;
    flex: none;
  }

  textarea,
  input[type='text'],
  input[type='search'] {
    border: 1px solid var(--ui-border);
    background: var(--ui-bg-control);
    font: inherit;
    color: inherit;
    padding: 12px;
    border-radius: var(--ui-radius-md);
    width: 100%;
    min-width: 0;
    resize: vertical;
  }

  progress {
    flex: 1;
    min-width: 0;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ui-primary);
  }

  .bar span {
    min-width: 32px;
    text-align: right;
  }
`

export const SC_Preview = styled.div`
  font-size: var(--orbit-font-sm);
  background: var(--ui-bg-control);
  border-radius: var(--ui-radius-md);
  padding: 12px 16px;

  a {
    display: block;
  }

  strong {
    color: var(--ui-primary);
  }

  .quick {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    margin: 6px -8px -8px;
  }

  .quick button {
    padding: 6px 9px;
  }

  .excerpt {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
`
