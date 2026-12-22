import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Toolbar = styled.section`
  min-width: 0;
  padding: 12px;
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  border: 1px solid var(--ui-border);
  box-shadow: var(--orbit-shadow);
  font-size: var(--orbit-font-sm);

  form,
  nav,
  .choices,
  [role='group'] {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  form > div {
    flex: 1;
  }

  nav {
    overflow: auto;
    margin-block: 8px;
    border-bottom: 1px solid var(--ui-border);
    scrollbar-width: thin;
  }

  nav a,
  nav button,
  .choices > button {
    display: inline-flex;
    flex: none;
    align-items: center;
    min-height: var(--orbit-target);
    background: transparent;
    color: var(--ui-text-muted);
    border: 0;
    padding: 6px 12px;
    cursor: pointer;
    font-weight: 600;
    text-decoration: none;
  }

  nav .selected {
    box-shadow: inset 0 -3px var(--ui-primary);
    color: var(--ui-primary);
  }

  nav :is(a, button):hover,
  .choices > button:hover {
    color: var(--ui-primary);
  }

  .choices {
    flex-wrap: wrap;
  }

  .choices > button {
    border-radius: var(--ui-radius-full);
    background: var(--ui-bg-control);
  }

  .choices > button[aria-pressed='true'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  [role='group'] {
    margin-inline-start: auto;
    gap: 2px;
  }

  [role='group'] [aria-pressed='true'] {
    color: var(--ui-primary);
    background: var(--orbit-soft);
  }

  .result {
    flex: 1 1 200px;
    padding: 4px 10px;
    font-weight: 600;
  }

  small {
    display: block;
    color: var(--ui-text-muted);
    font-weight: 400;
    font-size: inherit;
  }
`
export const SC_Grid = styled.div`
  display: grid;
  gap: var(--gap);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 258px), 1fr));
`
export const SC_Tile = styled.article`
  --summary-size: 32px;
  --summary-gap: 9px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 8px;
  border-radius: var(--ui-radius-lg);
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-panel);
  box-shadow: var(--orbit-shadow);

  &.current {
    border-color: var(--ui-primary);
  }

  a {
    text-decoration: none;
    color: inherit;
  }

  .poster {
    display: grid;
    place-items: center;
    position: relative;
    width: 100%;
    aspect-ratio: 16/9;
    border-radius: var(--ui-radius-md);
    overflow: hidden;
    background: linear-gradient(135deg, var(--orbit-soft), var(--orbit-violet-bg));
  }

  .poster img {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .poster .portrait {
    object-fit: contain;
    background: var(--orbit-video);
  }

  .poster svg {
    position: relative;
    color: var(--ui-primary);
    background: var(--ui-bg-panel);
    padding: 11px;
    border-radius: 50%;
    fill: currentcolor;
  }

  .poster:hover svg,
  .poster:focus-visible svg {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  time {
    position: absolute;
    bottom: 8px;
    right: 8px;
    padding: 2px 7px;
    background: var(--orbit-shade);
    border-radius: var(--ui-radius-full);
    font-size: 0.8125rem;
    color: var(--orbit-white);
  }

  .heading {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding-inline-start: 8px;
    margin-block: 4px;
  }

  .heading a {
    flex: 1;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    line-height: 1.35;
    margin-top: 10px;
    font-weight: 650;
  }

  .author {
    display: flex;
    margin: auto 8px 6px;
    font-size: var(--orbit-font-sm);
  }

  a:hover {
    color: var(--ui-primary);
  }
`
export const SC_Tracks = styled.ul`
  list-style: none;
  margin: 0;
  padding: 8px;
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  box-shadow: var(--orbit-shadow);
  border-radius: var(--ui-radius-lg);

  li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px;
    border-radius: var(--ui-radius-md);
  }

  li:hover,
  li.current {
    background: var(--ui-bg-control);
  }

  .cover,
  .track button {
    border: 0;
    cursor: pointer;
  }

  .cover,
  .open {
    display: grid;
    place-items: center;
    flex: none;
    width: var(--orbit-target);
    height: var(--orbit-target);
    border-radius: var(--ui-radius-md);
  }

  .cover {
    position: relative;
    overflow: hidden;
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  .cover img {
    position: absolute;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .cover img + svg {
    position: relative;
    filter: drop-shadow(0 1px 3px var(--orbit-video));
    color: var(--orbit-white);
    fill: currentcolor;
  }

  .current .cover {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  .track {
    flex: 1;
    min-width: 0;
    margin-inline-start: 6px;
  }

  .track button,
  .track a {
    display: block;
    text-align: start;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    width: 100%;
    padding: 0;
    background: none;
  }

  .track button {
    font-weight: 640;
  }

  a,
  time,
  small {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
    text-decoration: none;
  }

  time {
    font-variant-numeric: tabular-nums;
  }

  a:hover,
  .track button:hover,
  .current .track button {
    color: var(--ui-primary);
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    li {
      gap: 0;
      padding: 8px 0 8px 4px;
    }

    time {
      font-size: 0.75rem;
    }

    .track {
      margin-inline: 8px 4px;
    }

    .track button {
      font-size: var(--orbit-font-sm);
    }
  }
`

export const SC_Next = styled.section`
  padding: 8px;
  min-width: 0;
  border-radius: var(--ui-radius-md);
  border: 1px solid var(--ui-border);

  .head,
  .buttons,
  .countdown {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
  }

  .head {
    justify-content: space-between;
    margin-bottom: 6px;
  }

  .head > div:first-child {
    padding-inline: 8px;
  }

  .head a,
  small {
    display: block;
    color: var(--ui-primary);
    font-size: var(--orbit-font-sm);
  }

  .countdown {
    gap: 6px;
    padding: 8px;
    font-size: var(--orbit-font-sm);
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  .countdown span {
    flex: 1 1 170px;
  }

  ol {
    position: relative;
    max-height: 218px;
    overflow: auto;
    overscroll-behavior: contain;
  }
`
