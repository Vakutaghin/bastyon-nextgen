import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Profile = styled.div`
  display: grid;
  grid-template-columns: minmax(305px, 30%) minmax(0, 1fr);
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

  @media (max-width: ${() => BREAKPOINTS.DESKTOP}) {
    grid-template-columns: minmax(0, 1fr);
  }
`
export const SC_Cover = styled.div`
  grid-column: 1/-1;
  overflow: hidden;
  height: clamp(120px, 17vw, 260px);
  border-radius: var(--ui-radius-lg);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`
export const SC_Bio = styled.section`
  --face: 94px;
  min-width: 0;
  border-radius: var(--ui-radius-lg);
  background: var(--ui-bg-panel);
  box-shadow: var(--orbit-shadow);
  padding: var(--orbit-space);
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);

  .identity,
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

  .identity {
    justify-content: space-between;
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

  [data-testid='profile-cover'] + & .portrait {
    margin-top: calc(-0.5 * var(--face) - var(--gap) - var(--orbit-space));
  }

  h2,
  p {
    margin: 0;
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

  .paid {
    grid-column: 1 / -1;
    min-width: 0;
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
    flex: 1;
    max-width: 230px;
    padding-inline: 6px;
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
    justify-content: space-around;
    gap: 0;
    border-block: 1px solid var(--ui-border);
    padding: 10px 0;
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

  summary {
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

  @media (max-width: ${() => BREAKPOINTS.DESKTOP}) {
    --face: 74px;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);

    .identity,
    .about,
    .actions,
    .stats,
    details,
    .hint {
      grid-column: 1/-1;
    }

    .reputation {
      justify-content: flex-end;
    }

    .badges {
      grid-column: 1/-1;
    }
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    --face: 64px;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;

    .reputation {
      justify-content: flex-start;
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
