import styled from 'vue3-styled-components'
import { TRANSITIONS } from '@/styles/design-tokens'

export const SC_Button = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 9px 18px;
  min-height: var(--orbit-target);
  min-width: var(--orbit-target);
  max-width: 100%;
  border: 1px solid transparent;
  border-radius: var(--ui-radius-full);
  color: var(--orbit-white);
  background: var(--orbit-cta);
  font-weight: 600;
  line-height: 1.3;
  cursor: pointer;
  overflow-wrap: anywhere;
  transition: background-color ${() => TRANSITIONS.QUICK};

  svg {
    flex: none;
  }

  &[data-icon] {
    padding: 8px;
    flex: none;
  }

  &[data-variant='soft'] {
    color: var(--ui-primary);
    background: var(--ui-bg-control);
  }

  &[data-variant='ghost'] {
    color: var(--orbit-ink);
    background: transparent;
  }

  &[data-variant='primary'],
  &[data-variant='danger'] {
    --orbit-focus-fill: var(--orbit-track);
  }

  &[data-variant='danger'] {
    background: var(--orbit-danger);
  }

  &:disabled {
    opacity: 0.55;
    cursor: default;
  }

  @media (hover: hover) {
    &[data-variant='ghost']:enabled:hover {
      background-color: var(--ui-bg-control);
    }

    &[data-variant='soft']:enabled:hover {
      background-color: var(--orbit-soft);
    }

    &[data-variant='primary']:enabled:hover,
    &[data-variant='danger']:enabled:hover {
      filter: brightness(1.08);
    }
  }

  &:enabled:active {
    transform: scale(0.98);
  }

  i {
    width: 1em;
    height: 1em;
    flex: none;
    border: 2px solid currentcolor;
    border-right-color: transparent;
    border-radius: 50%;
    animation: orbit-revolve 0.85s linear infinite;
  }
`

export const SC_Field = styled.div`
  display: grid;
  gap: 7px;
  min-width: 0;
  font-weight: 560;
  overflow-wrap: anywhere;

  label[data-hidden] {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  > div {
    background: var(--ui-bg-control);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    display: flex;
    align-items: center;
    min-width: 0;
    padding-inline: 14px;
    gap: 10px;
    color: var(--ui-text-muted);
  }

  > div:focus-within {
    background: var(--orbit-soft);
  }

  > div:has([aria-invalid='true']) {
    border-color: var(--orbit-error);
  }

  input {
    --orbit-focus-shadow: none;
    flex: 1;
    min-height: var(--orbit-target);
    min-width: 0;
    background: transparent;
    color: var(--ui-text);
    border: 0;
    padding: 0;
    font-size: 1rem;
    font-weight: 450;
    outline: none;
  }

  input::placeholder {
    color: var(--ui-text-muted);
    opacity: 1;
  }

  small {
    color: var(--ui-text-muted);
    font-weight: 400;
    font-size: var(--orbit-font-sm);
  }

  [role='alert'] {
    color: var(--orbit-error);
  }
`

export const SC_Switch = styled.label`
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: var(--orbit-target);
  padding-block: 12px;
  cursor: pointer;
  font-weight: 570;
  overflow-wrap: anywhere;

  small {
    display: block;
    margin-top: 2px;
    font-weight: 400;
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  input {
    appearance: none;
    margin: 0;
    flex: none;
    border: 0;
    border-radius: var(--ui-radius-full);
    background: var(--orbit-switch);
    width: 40px;
    height: 24px;
    cursor: pointer;
  }

  input::before {
    content: '';
    display: block;
    width: 18px;
    height: 18px;
    margin: 3px;
    background: var(--orbit-white);
    border-radius: 50%;
    transition: transform ${() => TRANSITIONS.FAST};
  }

  input:disabled {
    cursor: default;
    opacity: 0.55;
  }

  input:checked {
    background: var(--orbit-cta);
  }

  input:checked::before {
    transform: translateX(16px);
  }

  @media (prefers-contrast: more) {
    input:not(:checked)::before {
      background: var(--ui-bg-panel);
    }

    input:checked:not(:focus-visible) {
      outline: 1px solid var(--ui-text);
    }
  }
`

export const SC_List = styled.section`
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li + li {
    border-top: 1px solid var(--ui-border);
  }

  p {
    color: var(--ui-text-muted);
    text-align: center;
    overflow-wrap: anywhere;
  }

  p[role='alert'] {
    color: var(--orbit-error);
  }
`

export const SC_Emoji = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;

  div {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(var(--orbit-target), 1fr));
  }

  div:last-child {
    overflow: auto;
    overscroll-behavior: contain;
    max-height: min(40vh, 20rem);
  }

  button {
    border: none;
    background: transparent;
    cursor: pointer;
    font-size: 1.4rem;
    min-height: var(--orbit-target);
    border-radius: var(--ui-radius-md);
  }

  button:hover,
  button[aria-pressed='true'] {
    background: var(--orbit-soft);
  }
`
