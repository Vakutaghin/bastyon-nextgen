import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Stack = styled.div`
  display: grid;
  gap: var(--gap, 16px);
  grid-template-columns: minmax(0, 1fr);
`
export const SC_Create = styled.div`
  flex: none;
  margin-left: 6px;

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    button {
      padding: 8px;
    }

    span {
      display: none;
    }
  }
`
export const SC_Panel = styled.section`
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  padding: var(--orbit-space);

  header,
  .ranking,
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
  }

  h2 {
    overflow-wrap: anywhere;
    font-size: 1.125rem;
    margin: 0;
    letter-spacing: -0.03em;
    margin-right: auto;
    line-height: 1.18;
  }

  .row,
  .tags button {
    border-radius: var(--ui-radius-md);
    border: 0;
    background: transparent;
    font-size: var(--orbit-font-sm);
    text-align: left;
    cursor: pointer;
    overflow-wrap: anywhere;
  }

  .row {
    color: inherit;
    text-decoration: none;
    min-height: var(--orbit-target);
    margin-top: 6px;
    padding: 8px 0;
    font-weight: 600;
  }

  .suggestion {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .suggestion .row {
    min-width: 0;
  }

  .suggestion span {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .ranking {
    min-height: var(--orbit-target);
    justify-content: space-between;
    color: inherit;
    text-decoration: none;
  }

  .ranking:hover,
  .row:hover {
    color: var(--ui-primary);
  }

  .row svg:last-child {
    margin-left: auto;
    color: var(--ui-text-muted);
    flex: none;
  }

  .row small {
    display: block;
    color: var(--ui-text-muted);
    font-weight: 450;
    font-size: 0.8rem;
  }

  .row b {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    flex: none;
    border-radius: 50%;
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  .row img {
    width: 38px;
    height: 38px;
    object-fit: cover;
    border-radius: 50%;
  }

  .row:nth-child(3) b {
    color: var(--orbit-sky);
    background: var(--orbit-sky-bg);
  }

  .row:nth-child(4) b {
    color: var(--orbit-violet);
    background: var(--orbit-violet-bg);
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 15px;
  }

  .tags button {
    background: var(--ui-bg-control);
    color: var(--ui-primary);
    padding: 7px 10px;
    max-width: 100%;
  }

  .tags button:hover {
    background: var(--orbit-soft);
  }
`
