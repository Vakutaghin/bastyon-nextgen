import { BREAKPOINTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'

export const SC_PlayerPending = styled.div`
  width: 100%;
  max-width: min(100%, calc(78vh * 1.7778));
  margin: auto;
  aspect-ratio: 16 / 9;
  border-radius: var(--ui-radius-md);
  background: var(--ui-bg-control);
  animation: orbit-shimmer 1.4s linear infinite;
`

export const SC_Post = styled.article`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  padding: var(--orbit-space);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  overflow-wrap: anywhere;
  scroll-margin-top: calc(var(--top) + 16px);

  &[data-reader='true'] {
    padding: 0;
    border: 0;
    box-shadow: none;
  }

  .failed {
    padding: 12px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  .failed strong {
    color: var(--orbit-error);
  }

  > .boost {
    color: var(--orbit-violet);
    font-weight: 600;
  }

  .caption {
    display: flex;
    align-items: baseline;
    gap: 6px 12px;
    flex-wrap: wrap;
  }

  .caption h2 {
    flex: 1 1 12rem;
    min-width: 0;
  }

  .caption.full {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .views {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .views svg {
    flex: none;
  }

  h2,
  p {
    margin: 0;
  }

  h2 {
    font-size: clamp(1.2rem, 2vw, 1.55rem);
    letter-spacing: -0.035em;
    line-height: 1.2;
  }

  p {
    white-space: pre-wrap;
    color: var(--orbit-ink);
    line-height: 1.56;
  }

  a {
    color: inherit;
    text-decoration: none;
  }

  p.teaser {
    cursor: pointer;
  }

  .timecode {
    background: var(--ui-bg-control);
    color: var(--ui-primary);
    padding: 0 6px;
    border: 0;
    border-radius: var(--ui-radius-md);
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  p a {
    text-decoration: underline;
    color: var(--ui-primary);
    user-select: text;
    -webkit-user-drag: none;
  }

  a:hover {
    color: var(--ui-primary);
  }

  > button {
    justify-self: start;
  }

  .origin {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ui-primary);
    font-weight: 550;
    user-select: text;
    -webkit-user-drag: none;
  }

  .origin svg {
    flex: none;
  }
`

export const SC_Author = styled.header`
  display: flex;
  align-items: center;
  gap: 10px;

  a:first-child {
    display: flex;
    align-items: center;
    min-width: 0;
    gap: 12px;
    margin-right: auto;
  }

  b {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    background: var(--orbit-soft);
    color: var(--ui-primary);
    border-radius: 50%;
    overflow: hidden;
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  span {
    min-width: 0;
  }

  strong,
  time {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  strong svg {
    vertical-align: middle;
    color: var(--ui-primary);
  }

  .meta,
  .rep {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    row-gap: 0;
  }

  .rep {
    gap: 2px;
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    .meta,
    .rep {
      font-size: 0.75rem;
    }

    .meta {
      column-gap: 4px;
    }
  }

  .open {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--orbit-target);
    height: var(--orbit-target);
    border-radius: 50%;
    background: var(--ui-bg-control);
    color: var(--ui-primary);
  }

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    gap: 3px;

    a:first-child {
      gap: 7px;
    }

    b {
      width: 38px;
      height: 38px;
    }
  }

  .open:hover {
    background: var(--orbit-soft);
  }
`

export const SC_Footer = styled.footer`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: clamp(0px, 1vw - 3px, 6px);
  padding-top: 8px;
  margin-bottom: -8px;
  border-top: 1px solid var(--ui-border);

  @media (max-width: ${() => BREAKPOINTS.SMALL_MOBILE}) {
    --orbit-target: 40px;
    gap: 0;

    /* Let the trailing icon use the card padding without shrinking its hit area. */
    > .post-actions {
      margin-inline-end: -10px;
    }
  }
  color: var(--ui-text-muted);
  font-size: var(--orbit-font-sm);
  font-weight: 600;

  > .post-actions {
    display: flex;
    align-items: center;
    gap: inherit;
    margin-inline-start: auto;
  }

  a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: var(--orbit-target);
    min-height: var(--orbit-target);
  }
`
