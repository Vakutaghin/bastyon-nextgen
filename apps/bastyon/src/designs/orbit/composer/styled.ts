import { BREAKPOINTS, VIEWPORT_HEIGHTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'
import { fieldListStyles } from '../overlays/field-list.styled'

export const SC_Card = styled.section`
  background: var(--ui-bg-panel);
  padding: var(--orbit-space);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  margin: 0 auto;
  max-width: 48rem;
`
export const SC_Editor = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(8px, 5vh - 24px, 15px);
  overflow-wrap: anywhere;

  .row,
  .modes,
  .box label,
  .tags label,
  .help {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .row {
    flex-wrap: wrap;
  }

  .row > span:not(.symbol) {
    min-width: 0;
    flex: 1;
  }

  .row .help {
    margin-left: auto;
    min-width: var(--orbit-target);
    min-height: var(--orbit-target);
    justify-content: center;
    color: var(--ui-text-muted);
    border-radius: 50%;
  }

  .row .help:hover {
    background: var(--ui-bg-control);
    color: var(--ui-primary);
  }

  .modes {
    gap: 3px;
    padding: 4px;
    border-radius: var(--ui-radius-full);
    background: var(--ui-bg-control);
  }

  .modes button {
    flex: 1;
    padding: 6px 2px;
    font-size: var(--orbit-font-sm);
    min-width: 0;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .modes button svg {
      display: none;
    }
  }

  textarea,
  .headline,
  input:not([hidden]),
  select {
    width: 100%;
    min-width: 0;
    min-height: var(--orbit-target);
    padding: 9px 12px;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-panel);
    color: var(--ui-text);
    font-size: 1rem;
    line-height: 1.5;
  }

  textarea {
    --orbit-focus-shadow: inset 0 0 0 2px var(--orbit-ring);

    min-height: clamp(5.5rem, 16vh, 7rem);
    max-height: 50vh;
    padding: 12px 16px;
    border: 0;
    background: var(--ui-bg-control);
    resize: none;
    font-size: 1.12rem;
  }

  .headline {
    padding: 4px;
    border-color: transparent;
    font-weight: 650;
    font-size: var(--orbit-font-title);
    letter-spacing: -0.025em;
  }

  textarea::placeholder,
  input::placeholder {
    color: var(--ui-text-muted);
    opacity: 1;
  }

  .tools {
    gap: 6px;
  }

  .options {
    justify-content: flex-start;
    padding-inline: 6px;
    font-size: var(--orbit-font-sm);
    text-align: left;
  }

  .options span {
    flex: 1;
  }

  .options[aria-expanded='true'] svg:last-child {
    transform: rotate(180deg);
  }

  .box,
  .tags {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    padding: 12px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  .box img {
    max-width: 100%;
    max-height: 28vh;
    border-radius: var(--ui-radius-md);
  }

  .box img.thumb {
    width: 56px;
    height: 40px;
    object-fit: cover;
  }

  .box label {
    flex: 1 1 10rem;
    align-items: stretch;
    flex-direction: column;
    font-size: var(--orbit-font-sm);
    font-weight: 560;
  }

  .box .prefs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    gap: 10px;
  }

  .box input:not([hidden]) {
    flex: 1;
    max-width: 100%;
  }

  .box input[type='datetime-local'] {
    display: block;
    appearance: none;
    text-align: left;
  }

  .box button[data-variant='soft'] {
    background: var(--ui-bg-panel);
  }

  .track {
    padding-block: 4px;
  }

  .track[data-active='true'] {
    background: var(--orbit-soft);
  }

  .grip {
    touch-action: none;
  }

  progress {
    width: 100%;
    accent-color: var(--ui-primary);
  }

  small {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  [role='alert'],
  small[data-error='true'] {
    color: var(--orbit-error);
  }

  .link {
    flex-wrap: nowrap;
  }

  .link > div {
    max-width: 100%;
    flex: 1;
    min-width: 0;
  }

  .tags {
    background: transparent;
    border-top: 1px solid var(--ui-border);
    border-radius: 0;
    padding: 8px 0 0;
    gap: 6px;
  }

  .tags .tag-warning {
    color: var(--orbit-error);
    font-size: var(--orbit-font-sm);
    font-weight: 600;
    cursor: text;
    width: fit-content;
    max-width: 100%;
  }

  .tags .row > label:has([aria-invalid='true']) {
    border-radius: var(--ui-radius-md);
    box-shadow: inset 0 0 0 1px var(--orbit-error);
    padding-inline: 10px;
    color: var(--orbit-error);
  }

  .tags .row > label {
    flex: 1 1 11rem;
    color: var(--ui-text-muted);
  }

  .tags .row > label input:not([hidden]) {
    flex: 1;
    border: 0;
    padding-inline: 2px;
  }

  .tags .row > label:focus-within {
    color: var(--ui-primary);
  }

  .tags button {
    font-size: var(--orbit-font-sm);
    padding-inline: 10px;
  }

  .suggest {
    ${() => fieldListStyles}
  }

  .suggest button {
    display: flex;
    align-items: center;
    gap: 10px;
    background: none;
    border: none;
    padding: 6px 10px;
    min-height: var(--orbit-target);
    text-align: left;
    border-radius: var(--ui-radius-md);
    cursor: pointer;
  }

  .suggest button:hover,
  .suggest button[data-active='true'] {
    background: var(--ui-bg-control);
    color: var(--ui-primary);
  }
`
export const SC_Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  @media (min-height: ${() => VIEWPORT_HEIGHTS.KEYBOARD_OPEN}) {
    &[data-modal='true'] {
      position: sticky;
      bottom: 0;
      padding: 8px 0;
      margin-block: -8px;
      background: var(--ui-bg-panel);
      box-shadow: 0 -4px 8px var(--ui-bg-panel);
    }
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    button {
      padding-inline: 8px;
      font-size: var(--orbit-font-sm);
    }

    button svg {
      display: none;
    }
  }

  button:last-child {
    margin-left: auto;
  }
`
export const SC_Choices = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 4px;

  button {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: var(--orbit-target);
    border: 0;
    background: none;
    text-align: left;
    font-weight: 600;
    padding: 10px;
    cursor: pointer;
    border-radius: var(--ui-radius-md);
  }

  button:enabled:hover {
    background: var(--ui-bg-control);
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  small {
    display: block;
    color: var(--ui-text-muted);
    font-weight: 400;
    margin-top: 4px;
  }
`
