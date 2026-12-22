import { BREAKPOINTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'
export const SC_Box = styled.section`
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  padding: var(--orbit-space);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  overflow-wrap: anywhere;

  h2,
  p {
    margin: 0;
  }

  h2 {
    font-size: var(--orbit-font-title);
    letter-spacing: -0.03em;
  }

  p {
    white-space: pre-wrap;
  }

  small {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  a {
    color: var(--ui-primary);
    text-decoration: none;
    width: fit-content;
    max-width: 100%;
  }

  svg {
    vertical-align: middle;
  }

  .line,
  .hero,
  .filters button {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .tools .mine {
    margin-inline-end: auto;
  }

  .tools .help[open] {
    flex-basis: 100%;
  }

  .tools summary {
    cursor: pointer;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  .groups {
    justify-content: space-between;
  }

  .tools .help[open] + .end {
    margin-inline-start: auto;
  }

  .filters button {
    padding: 8px 12px;
    min-height: var(--orbit-target);
    background: var(--ui-bg-control);
    border: 0;
    border-radius: var(--ui-radius-full);
    cursor: pointer;
    color: var(--orbit-ink);
    font-weight: 600;
    font-size: var(--orbit-font-sm);
  }

  .filters span {
    font-variant-numeric: tabular-nums;
  }

  .filters button[aria-pressed='true'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  .hero {
    gap: 16px;
  }

  .details {
    flex: 1 1 220px;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }

  .cover {
    width: min(100%, 200px);
    aspect-ratio: 16/9;
    display: grid;
    place-items: center;
    color: var(--ui-primary);
    background: var(--orbit-soft);
    border-radius: var(--ui-radius-md);
    overflow: hidden;
  }

  .cover.square {
    width: min(100%, 144px);
    aspect-ratio: 1;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .tools .mine {
      display: none;
    }

    .end {
      margin-inline-start: auto;
    }

    .hero {
      flex-wrap: nowrap;
      gap: 10px;
    }

    .cover,
    .cover.square {
      width: 24%;
      aspect-ratio: 1;
    }

    .details {
      flex: 1;
    }

    .details h2 {
      font-size: 1.125rem;
    }

    .compact {
      display: flex;
      gap: 8px;
    }

    select {
      min-width: 0;
      min-height: var(--orbit-target);
      flex: 1;
      color: var(--ui-primary);
      background: var(--ui-bg-control);
      border: 1px solid var(--ui-border);
      border-radius: var(--ui-radius-md);
      font-size: var(--orbit-font-sm);
      padding: 6px;
    }

    .line .aux {
      font-size: 0;
      gap: 0;
      padding: 8px;
      min-width: var(--orbit-target);
    }
  }

  .cover img {
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: cover;
  }
`
export const SC_Builtins = styled.nav`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
  gap: 10px;

  a {
    display: grid;
    align-items: center;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 6px 10px;
    padding: 14px;
    background: var(--ui-bg-panel);
    border-radius: var(--ui-radius-md);
    border: 1px solid var(--ui-border);
    text-decoration: none;
    color: var(--ui-primary);
    font-size: var(--orbit-font-sm);
    overflow-wrap: anywhere;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr));

    a {
      padding: 10px;
      gap: 4px;
      grid-template-columns: minmax(0, 1fr) auto;
    }

    b,
    a small {
      grid-column: 1/-1;
    }

    span {
      grid-area: 1/2;
    }
  }

  a:hover {
    border-color: var(--ui-primary);
  }

  small {
    grid-column: 2/-1;
    color: var(--ui-text-muted);
  }
`
export const SC_Shelf = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  gap: var(--gap);

  article {
    position: relative;
    min-width: 0;
    background: var(--ui-bg-panel);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-lg);
    box-shadow: var(--orbit-shadow);
  }

  article:hover {
    border-color: var(--ui-primary);
  }

  a {
    display: block;
    padding: 8px 8px 14px;
    color: inherit;
    text-decoration: none;
  }

  .art {
    display: grid;
    place-items: center;
    position: relative;
    height: 128px;
    overflow: hidden;
    border-radius: var(--ui-radius-md);
    background: linear-gradient(135deg, var(--orbit-soft), var(--ui-bg-control));
    color: var(--ui-primary);
  }

  .art img {
    width: 100%;
    height: 128px;
    object-fit: cover;
  }

  small {
    position: absolute;
    bottom: 8px;
    left: 8px;
    background: var(--ui-bg-panel);
    color: var(--orbit-ink);
    padding: 5px 9px;
    display: flex;
    gap: 6px;
    align-items: center;
    border-radius: var(--ui-radius-full);
    font-weight: 600;
  }

  b,
  span,
  strong {
    display: block;
    margin-inline: 8px 44px;
    overflow-wrap: anywhere;
  }

  b {
    margin-block: 10px 4px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  span,
  strong {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  strong {
    color: var(--ui-primary);
  }

  .menu {
    position: absolute;
    right: 6px;
    top: 140px;
  }

  &.compact a {
    display: grid;
    grid-template-columns: 72px minmax(0, 1fr);
    align-content: center;
    padding: 8px;
  }

  &.compact .art {
    grid-row: 1 / 4;
    height: 64px;
  }

  &.compact .art img {
    height: 64px;
  }

  &.compact small {
    display: none;
  }

  &.compact :is(b, span, strong) {
    margin-inline: 12px 4px;
  }

  &.compact b {
    margin-block: 6px 2px;
  }
`
