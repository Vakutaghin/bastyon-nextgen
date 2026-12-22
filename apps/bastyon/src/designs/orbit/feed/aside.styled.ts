import { BREAKPOINTS } from '@/styles/design-tokens'
import styled from 'vue3-styled-components'

export const SC_Shelf = styled.section`
  min-width: 0;
  background: linear-gradient(115deg, var(--orbit-soft), transparent 75%), var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  border: 1px solid var(--ui-border);
  box-shadow: var(--orbit-shadow);
  padding: 8px var(--orbit-space) 10px;

  header,
  h2,
  a {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  header {
    flex-wrap: wrap;
  }

  h2 {
    font-size: 1rem;
    letter-spacing: -0.02em;
    margin: 0 auto 0 0;
  }

  h2 svg {
    color: var(--ui-primary);
  }

  a {
    text-decoration: none;
    color: inherit;
    font-size: var(--orbit-font-sm);
    font-weight: 550;
  }

  header a {
    color: var(--ui-primary);
    min-height: var(--orbit-target);
  }

  .steps {
    display: flex;
    align-items: center;
  }

  @media (max-width: ${() => BREAKPOINTS.MOBILE}) {
    .steps {
      display: none;
    }
  }

  .tiles {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scrollbar-width: thin;
    overscroll-behavior-inline: contain;
    padding: 3px;
  }

  .tiles > * {
    flex: 0 0 80px;
    min-width: 0;
    flex-direction: column;
    text-align: center;
    scroll-snap-align: start;
    border-radius: var(--ui-radius-md);
    padding: 6px 2px;
    height: 96px;
  }

  .tiles a:hover {
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  b {
    position: relative;
    display: grid;
    place-items: center;
    margin: 0 auto;
    width: 44px;
    height: 44px;
    flex: none;
    background: var(--ui-bg-control);
    color: var(--ui-primary);
    border-radius: var(--ui-radius-md);
    overflow: hidden;
  }

  a b {
    margin: 0;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  span {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    line-height: 1.25;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
`

export const SC_Recent = styled.div`
  font-size: var(--orbit-font-sm);

  a {
    display: flex;
    gap: 9px;
    padding: 12px 0;
    color: inherit;
    text-decoration: none;
  }

  a + a {
    border-top: 1px solid var(--ui-border);
  }

  b {
    position: relative;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    flex: none;
    border-radius: 50%;
    overflow: hidden;
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  a > span {
    min-width: 0;
  }

  strong {
    display: block;
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }

  a:hover strong {
    color: var(--ui-primary);
  }

  span span {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: var(--ui-text-muted);
    overflow-wrap: anywhere;
  }
`
