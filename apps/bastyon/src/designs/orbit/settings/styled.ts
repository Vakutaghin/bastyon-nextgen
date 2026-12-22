import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Frame = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--gap, 16px);
  align-items: start;

  nav {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    padding: 6px;
    border-radius: var(--ui-radius-lg);
    background: var(--ui-bg-panel);
    scrollbar-width: thin;
    box-shadow: var(--orbit-shadow);
  }

  nav button {
    display: flex;
    gap: 10px;
    align-items: center;
    flex: none;
    min-height: var(--orbit-target);
    padding: 8px 14px;
    border-radius: var(--ui-radius-full);
    color: var(--orbit-ink);
    border: 0;
    background: transparent;
    cursor: pointer;
    text-align: left;
    font-size: var(--orbit-font-sm);
    font-weight: 580;
  }

  nav button:hover {
    background: var(--ui-bg-control);
  }

  nav button[aria-current] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  nav svg {
    flex: none;
  }

  @media (min-width: ${() => BREAKPOINTS.DESKTOP}) {
    grid-template-columns: 236px minmax(0, 1fr);

    nav {
      flex-direction: column;
      padding: 10px;
      position: sticky;
      top: calc(var(--top) + var(--gap));
      max-height: calc(100dvh - var(--top) - 2 * var(--gap));
      overflow: auto;
    }

    nav button {
      border-radius: var(--ui-radius-md);
      overflow-wrap: anywhere;
    }
  }
`
export const SC_Panel = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  min-width: 0;

  .card {
    padding: var(--orbit-space);
    border-radius: var(--ui-radius-lg);
    background: var(--ui-bg-panel);
    box-shadow: var(--orbit-shadow);
    min-width: 0;
  }

  .card + .card,
  .card > * + * {
    margin-top: 10px;
  }

  .card > .row + *,
  .card > label + *,
  .move + .move {
    padding-top: 12px;
    border-top: 1px solid var(--ui-border);
  }

  .card > label:first-child {
    padding-top: 0;
  }

  .card > label:last-child {
    padding-bottom: 0;
  }

  h2,
  h3,
  p {
    margin: 0;
  }

  h2,
  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 1.08rem;
  }

  h2 {
    font-size: 1.22rem;
  }

  h2:not(:first-child) {
    margin-top: 10px;
  }

  p,
  small,
  details {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  small {
    display: block;
  }

  .topic {
    color: var(--ui-primary);
    display: inline-flex;
    padding: 5px;
    flex: none;
  }

  summary {
    cursor: pointer;
    color: var(--ui-primary);
  }

  .row,
  .bar,
  .options,
  .move,
  .person,
  .handle {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .row,
  .bar {
    justify-content: space-between;
  }

  .row {
    padding-block: 6px;
  }

  .info,
  .person {
    flex: 1 1 220px;
    min-width: 0;
  }

  .options {
    gap: 6px;
  }

  .options > .options {
    flex-wrap: wrap;
  }

  .info p,
  .info small {
    margin-top: 4px;
  }

  .info p + small,
  .bar small {
    color: var(--ui-primary);
  }

  .choice,
  .handle,
  .person,
  select {
    border: 0;
    background: var(--ui-bg-control);
    min-height: var(--orbit-target);
    padding: 8px 13px;
    color: var(--orbit-ink);
    border-radius: var(--ui-radius-md);
    cursor: pointer;
    font-weight: 560;
    max-width: 100%;
    font-size: var(--orbit-font-sm);
  }

  .choice[aria-pressed='true'],
  .choice[aria-checked='true'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  .choice:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .choice:enabled:not([aria-pressed='true'], [aria-checked='true']):hover,
  .handle:hover,
  .person:hover {
    background: var(--orbit-soft);
  }

  .warning,
  .warn,
  [role='alert'] {
    color: var(--orbit-error);
  }

  .secret {
    padding: 12px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    user-select: text;
  }

  .avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: var(--orbit-soft);
    color: var(--ui-primary);
    overflow: hidden;
  }

  .avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .person {
    text-align: left;
  }

  .move {
    flex-wrap: nowrap;
    gap: 4px;
  }

  .move label {
    flex: 1;
    min-width: 0;
  }

  .move svg {
    flex: none;
    color: var(--ui-primary);
  }

  .move + .move {
    padding-top: 0;
  }

  .handle {
    cursor: grab;
    touch-action: none;
    flex: none;
    padding: 10px;
    background: transparent;
  }

  .handle svg {
    color: var(--ui-text-muted);
  }

  .dragging {
    background: var(--orbit-soft);
  }

  .announcement {
    position: absolute;
    clip-path: inset(50%);
    height: 1px;
    width: 1px;
    overflow: hidden;
  }

  .release a {
    color: var(--ui-primary);
  }

  .release li + li {
    margin-top: 6px;
  }

  .release ul {
    padding-inline-start: 20px;
  }

  .release pre {
    overflow: auto;
  }

  [data-settings-section] {
    scroll-margin-top: calc(var(--top) + 16px);
  }

  progress {
    accent-color: var(--ui-primary);
    width: 100%;
  }

  textarea {
    width: 100%;
    border: 1px solid var(--ui-border);
    background: var(--ui-bg-control);
    padding: 10px;
    border-radius: var(--ui-radius-md);
  }

  .selected {
    color: var(--ui-primary);
  }

  input[type='radio'] {
    accent-color: var(--ui-primary);
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .move svg:not(.handle svg) {
      display: none;
    }

    .choice {
      padding-inline: 10px;
    }
  }
`
export const SC_Form = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  text-align: center;

  label {
    display: grid;
    gap: 5px;
    text-align: left;
    width: 100%;
  }

  input {
    min-height: var(--orbit-target);
    min-width: 0;
    width: 100%;
    padding: 10px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    border: 1px solid var(--ui-border);
  }

  .warning,
  [role='alert'] {
    color: var(--orbit-error);
  }

  small {
    color: var(--ui-text-muted);
  }

  p {
    margin: 0;
  }

  > div:has(> button) {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: center;
  }
`
