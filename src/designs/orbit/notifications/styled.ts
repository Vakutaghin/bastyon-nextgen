import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Clear = styled.button`
  display: inline-flex;
  justify-content: center;
  align-items: center;
  flex: 0 0 auto;
  gap: 8px;
  margin-inline-start: auto;
  min-height: var(--orbit-target);
  min-width: var(--orbit-target);
  max-width: 50%;
  border: 0;
  border-radius: var(--ui-radius-full);
  padding: 6px 14px;
  background: var(--ui-bg-control);
  color: var(--ui-primary);
  font-size: var(--orbit-font-sm);
  font-weight: 600;
  cursor: pointer;

  svg {
    flex: none;
  }

  &:hover {
    background: var(--orbit-soft);
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    padding: 0;

    span {
      display: none;
    }
  }
`

export const SC_Filters = styled.div`
  position: sticky;
  top: -6px;
  z-index: 1;
  padding-block: 6px 12px;
  background: var(--ui-bg-panel);

  b {
    font-size: 0.75rem;
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    > div {
      overflow: auto;
      flex-wrap: nowrap;
      padding: 4px;
    }

    button {
      flex: none;
      min-height: var(--orbit-target);
    }
  }
`

export const SC_Links = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  width: 100%;
  color: var(--ui-text-muted);
  font-size: var(--orbit-font-sm);

  a {
    display: inline-flex;
    align-items: center;
    min-height: var(--orbit-target);
    gap: 8px;
    font-weight: 600;
    color: var(--ui-primary);
    text-decoration: none;
  }

  button {
    padding-inline: 8px;
  }

  &[role] {
    justify-content: center;
    padding-block: 20px;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    a {
      width: var(--orbit-target);
      justify-content: center;
    }

    a span {
      display: none;
    }

    button {
      flex: 1;
    }
  }

  &:empty {
    display: none;
  }
`

export const SC_Events = styled.ul`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  list-style: none;
  padding: 0;
  margin: 0;
  gap: 10px;

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    border-radius: var(--ui-radius-md);
    border: 1px solid var(--ui-border);
    padding: 12px 16px;
    overflow-wrap: anywhere;
    line-height: 1.45;
  }

  li[data-new='true'] {
    background: var(--ui-bg-control);
    border-color: transparent;
  }

  li[data-new='true'] .actor strong::before {
    content: '';
    background: var(--ui-primary);
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }

  .line,
  .row,
  .votes,
  .headline,
  .kind,
  a,
  small {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .line {
    justify-content: space-between;
  }

  .row,
  .headline {
    flex-wrap: wrap;
  }

  .actor,
  .body {
    border: 0;
    padding: 0;
    min-width: 0;
    width: 100%;
    background: transparent;
    text-align: start;
    overflow-wrap: anywhere;
  }

  .actor {
    display: flex;
    align-items: center;
    min-height: var(--orbit-target);
  }

  .actor > div {
    width: 100%;
  }

  .body {
    display: grid;
    gap: 6px;
    line-height: 1.45;
  }

  button.body,
  button.actor {
    cursor: pointer;
  }

  button.body:hover .headline,
  button.actor:hover strong,
  a {
    color: var(--ui-primary);
  }

  .kind {
    border-radius: var(--ui-radius-full);
    background: var(--orbit-soft);
    color: var(--ui-primary);
    padding: 4px 10px;
    font-weight: 600;
  }

  .kind[data-type='subscribe'],
  .kind[data-type='tip'] {
    color: var(--orbit-sky);
    background: var(--orbit-sky-bg);
  }

  .kind[data-type='rating'] {
    color: var(--orbit-violet);
    background: var(--orbit-violet-bg);
  }

  .body > strong {
    color: var(--ui-primary);
  }

  .body > .negative {
    color: var(--orbit-error);
  }

  .comment {
    white-space: pre-wrap;
  }

  .caption {
    display: block;
    padding-inline-start: 10px;
    border-inline-start: 2px solid var(--orbit-ring);
  }

  .snippet {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }

  .spinner {
    animation: orbit-revolve 1s linear infinite;
  }

  small,
  .headline,
  .row {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  .row button {
    padding-inline: 10px;
  }

  .row button[data-variant='soft'] {
    background: var(--orbit-soft);
  }

  .votes button[aria-pressed='true'] {
    color: var(--ui-primary);
    opacity: 1;
    background: var(--orbit-soft);
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    li {
      padding: 8px 10px;
    }

    .row button {
      padding-inline: 6px;
    }

    .votes {
      gap: 0;
    }
  }
`
