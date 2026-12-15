import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Profile = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--gap);
  align-items: start;

  .publications {
    scroll-margin-top: calc(var(--top) + var(--gap));
    min-width: 0;
  }

  form > div > div {
    background: var(--ui-bg-panel);
    border-radius: var(--ui-radius-full);
    padding-right: 4px;
    gap: 0;
  }
`
export const SC_Cover = styled.div`
  overflow: hidden;
  height: clamp(112px, 14vw, 224px);
  margin-bottom: calc(-1 * var(--gap));
  border-radius: var(--ui-radius-lg) var(--ui-radius-lg) 0 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`
export const SC_Bio = styled.section`
  --face: 86px;
  min-width: 0;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-panel);
  box-shadow: var(--orbit-shadow);
  padding: var(--orbit-space);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;

  .identity {
    flex: 1 1 100%;
    display: grid;
    grid-template-columns: var(--face) minmax(0, 1fr) auto var(--orbit-target);
    align-items: center;
    gap: 16px;
    min-width: 0;
  }

  .identity > button {
    grid-area: 1 / -2;
  }

  .metadata,
  .reputation,
  .badges,
  .actions,
  .stats,
  .badges button,
  details a,
  details span,
  .address,
  .shortcut {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  svg {
    flex: none;
  }

  .metadata {
    flex-wrap: wrap;
    margin-top: 4px;
    column-gap: 12px;
  }

  .portrait {
    width: var(--face);
    height: var(--face);
    position: relative;
    display: grid;
    place-items: center;
    border-radius: 50%;
    color: var(--orbit-white);
    background: var(--orbit-cta);
    box-shadow: 0 0 0 5px var(--ui-bg-panel);
    font-size: 2rem;
    font-weight: 700;
  }

  .portrait img {
    position: absolute;
    inset: 0;
    object-fit: cover;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }

  [data-testid='profile-cover'] + & {
    border-top-left-radius: 0;
    border-top-right-radius: 0;
  }

  [data-testid='profile-cover'] + & .portrait {
    align-self: start;
    margin-top: calc(-0.25 * var(--face) - var(--orbit-space));
  }

  h2,
  p {
    margin: 0;
  }

  .hint,
  .about {
    flex-basis: 100%;
    min-width: 0;
  }

  h2 {
    font-size: var(--orbit-font-title);
    letter-spacing: -0.035em;
  }

  .reputation,
  details,
  .hint {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  .reputation svg,
  a,
  summary {
    color: var(--ui-primary);
  }

  .badges {
    flex-wrap: wrap;
  }

  .paid,
  .actions {
    min-width: 0;
    max-width: 100%;
  }

  .paid a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: var(--orbit-target);
    color: var(--ui-primary);
    text-decoration: none;
    font-weight: 600;
  }

  .actions {
    gap: 4px;
  }

  .actions button:first-child {
    padding-inline: 16px;
    font-size: var(--orbit-font-sm);
  }

  .actions button[data-icon] {
    padding-inline: 6px;
  }

  .about button {
    background: none;
    color: var(--ui-primary);
    cursor: pointer;
    border: 0;
    font-weight: 600;
  }

  .badges button,
  .stats button,
  .address {
    border: 0;
    cursor: pointer;
    background: transparent;
    color: inherit;
    overflow-wrap: anywhere;
  }

  .badges button {
    background: var(--orbit-violet-bg);
    color: var(--orbit-violet);
    font-size: 0.8rem;
    font-weight: 600;
    padding: 7px 10px;
    border-radius: var(--ui-radius-full);
  }

  .badges button[aria-expanded='true'] {
    box-shadow: inset 0 0 0 1px currentcolor;
  }

  .about {
    white-space: pre-wrap;
    line-height: 1.55;
  }

  .stats {
    gap: 0;
    width: clamp(300px, 25vw, 380px);
    font-variant-numeric: tabular-nums;
  }

  .stats button + button {
    border-inline-start: 1px solid var(--ui-border);
  }

  .stats button {
    flex: 1;
    min-width: 0;
    min-height: var(--orbit-target);
    padding: 0;
    color: var(--ui-text-muted);
    font-size: 0.75rem;
  }

  .stats b {
    display: block;
    color: var(--ui-text);
    font-size: 1.1rem;
    margin-bottom: 4px;
  }

  .stats button:hover,
  .stats button:hover b,
  .address:hover {
    color: var(--ui-primary);
  }

  .shortcut {
    flex: none;
    justify-content: center;
    width: var(--orbit-target);
    height: var(--orbit-target);
    background: var(--ui-bg-control);
    border-radius: 50%;
  }

  .actions:empty {
    display: none;
  }

  details {
    margin-inline-start: auto;
    min-width: 0;
    max-width: 100%;
  }

  details[open] {
    flex-basis: 100%;
  }

  summary {
    text-align: end;
    cursor: pointer;
    font-weight: 600;
    line-height: var(--orbit-target);
  }

  details a,
  details span,
  .address {
    min-height: var(--orbit-target);
    text-decoration: none;
    text-align: left;
    padding: 0;
  }

  details a:hover {
    text-decoration: underline;
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    --face: 64px;
    gap: 8px;

    .identity {
      grid-template-columns: var(--face) minmax(0, 1fr) var(--orbit-target);
      gap: 10px;
    }

    .stats {
      grid-column: 1 / -1;
      width: 100%;
      border-block: 1px solid var(--ui-border);
      padding: 10px 0;
    }
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .name,
    .metadata {
      display: contents;
    }

    .portrait,
    .identity > button {
      grid-row: 1 / 3;
    }

    .badges {
      grid-column: 1 / -1;
    }

    .actions {
      width: 100%;
    }

    .actions button:first-child {
      flex: 1;
      padding-inline: 6px;
    }
  }
`
export const SC_Tabs = styled.nav`
  display: flex;
  gap: 2px;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-panel);
  padding: 5px;
  overflow-x: auto;
  scrollbar-width: none;

  a {
    flex: 1;
    min-height: var(--orbit-target);
    display: grid;
    place-items: center;
    border-radius: var(--ui-radius-full);
    text-decoration: none;
    padding: 0 10px;
    white-space: nowrap;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
    font-weight: 600;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    a {
      padding: 0 4px;
    }
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    a {
      padding: 0 2px;
      font-size: 0.78rem;
    }
  }

  a:hover,
  a[aria-current='page'] {
    color: var(--ui-primary);
    background: var(--ui-bg-control);
  }
`
export const SC_People = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  a {
    flex: 1 1 150px;
  }

  b {
    display: grid;
    place-items: center;
    position: relative;
    width: 40px;
    height: 40px;
    flex: none;
    background: var(--ui-bg-control);
    border-radius: 50%;
    color: var(--ui-primary);
  }

  img {
    position: absolute;
    inset: 0;
    object-fit: cover;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }
`
