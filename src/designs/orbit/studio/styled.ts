import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Tools = styled.section`
  display: grid;
  gap: 14px;
  grid-template-columns: minmax(0, 1fr);
  padding: 16px;
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);

  .bar,
  .filters,
  [role='group'] {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .bar strong {
    margin-right: auto;
    color: var(--orbit-ink);
    font-size: var(--orbit-font-sm);
  }

  .filters input[type='search'] {
    text-overflow: ellipsis;
  }

  .filters > div:first-child {
    flex: 2 1 15rem;
  }

  select {
    flex: 1 1 9rem;
    min-width: 0;
    max-width: 100%;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: 0 8px;
    color: var(--orbit-ink);
    background: var(--ui-bg-panel);
    min-height: var(--orbit-target);
    font-size: var(--orbit-font-sm);
  }

  [role='group'] {
    gap: 0;
    margin-left: auto;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .bar strong,
    .filters > div:first-child {
      flex-basis: 100%;
    }
  }
`

export const SC_Videos = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;

  &.grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 1fr));
  }

  li {
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 10px;
    gap: 12px;
    cursor: pointer;
    background: var(--ui-bg-panel);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-lg);
    box-shadow: var(--orbit-shadow);
  }

  li:hover {
    border-color: var(--orbit-ring);
  }

  .preview,
  .name {
    border: 0;
    padding: 0;
    cursor: pointer;
  }

  .preview {
    position: relative;
    display: grid;
    place-items: center;
    width: 100%;
    aspect-ratio: 16/9;
    border-radius: var(--ui-radius-md);
    background: linear-gradient(130deg, var(--orbit-soft), var(--orbit-violet-bg));
    overflow: hidden;
    color: var(--ui-primary);
  }

  .preview img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .preview b,
  .preview i {
    position: absolute;
    background: var(--orbit-shade);
    color: var(--orbit-white);
    border-radius: var(--ui-radius-full);
    padding: 3px 8px;
    font-size: 0.78rem;
    font-weight: 560;
  }

  .preview b {
    right: 8px;
    bottom: 8px;
  }

  .preview i {
    display: grid;
    place-items: center;
    padding: 10px;
  }

  .preview:hover i {
    background: var(--orbit-cta);
  }

  .info {
    min-width: 0;
    flex: 1;
    padding-inline: 6px;
    display: grid;
    align-content: start;
    gap: 6px;
    overflow-wrap: anywhere;
  }

  .status,
  .actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .status span {
    background: var(--orbit-violet-bg);
    color: var(--orbit-violet);
    border-radius: var(--ui-radius-full);
    padding: 4px 9px;
    font-size: 0.78rem;
    font-weight: 600;
  }

  .status .posted {
    background: var(--orbit-sky-bg);
    color: var(--orbit-sky);
  }

  .name,
  p {
    min-width: 0;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    margin: 0;
    line-height: 1.35;
  }

  .name {
    font-size: 1.06rem;
    text-align: left;
    font-weight: 660;
    color: var(--ui-text);
    background: none;
    overflow-wrap: anywhere;
  }

  .name:hover {
    color: var(--ui-primary);
  }

  p,
  small {
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
  }

  .actions button {
    font-size: var(--orbit-font-sm);
    padding-inline: 10px;
  }

  .actions button:nth-last-child(2) {
    margin-left: auto;
  }

  .duration {
    display: none;
  }

  &.list .duration {
    display: inline;
  }

  &.list .preview b {
    display: none;
  }

  &.list li {
    display: grid;
    grid-template-columns: minmax(0, 28%) minmax(0, 1fr);
    align-items: center;
  }

  &.list .actions {
    grid-column: 1/-1;
  }

  &.list p {
    -webkit-line-clamp: 1;
  }

  @media (min-width: ${() => BREAKPOINTS.TABLET}) {
    &.list li {
      grid-template-columns: minmax(0, 22%) minmax(0, 1fr) minmax(14rem, 25%);
    }

    &.list .actions {
      grid-column: auto;
      justify-content: flex-end;
    }
  }
`
