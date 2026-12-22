import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'

export const SC_Intro = styled.section`
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  padding: 10px;
  border: 1px solid var(--ui-border);

  .tools-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px;
    align-items: center;
  }

  button[aria-expanded='true'] {
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  p {
    margin: 12px 4px 2px;
    font-size: var(--orbit-font-sm);
    line-height: 1.45;
    color: var(--ui-text-muted);
  }

  svg {
    flex: none;
  }
`

export const SC_Ranking = styled.ol`
  --summary-size: 44px;
  --action-width: 168px;
  margin: 0;
  padding: 6px 14px;
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);
  list-style: none;

  li {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 4px 0;
  }

  li + li {
    border-top: 1px solid var(--ui-border);
  }

  a {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto;
    align-items: center;
    flex: 1;
    min-width: 0;
    gap: 12px;
    text-decoration: none;
    color: inherit;
    border-radius: var(--ui-radius-md);
    padding: 12px 8px;
  }

  a:hover,
  a:focus-visible,
  li[data-me] a {
    background: var(--ui-bg-control);
  }

  .you {
    font-size: var(--orbit-font-sm);
    color: var(--ui-primary);
  }

  .rank,
  .metric {
    font-variant-numeric: tabular-nums;
    font-weight: 650;
  }

  .rank {
    display: grid;
    place-items: center;
    height: 32px;
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
    border-radius: 50%;
  }

  [data-place='1'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  [data-place='2'] {
    background: var(--orbit-violet-bg);
    color: var(--orbit-violet);
  }

  [data-place='3'] {
    background: var(--orbit-sky-bg);
    color: var(--orbit-sky);
  }

  .metric {
    text-align: end;
    color: var(--ui-primary);
    white-space: nowrap;
  }

  .metric small {
    display: block;
    font-weight: 450;
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  li[data-me] .metric {
    margin-inline-end: calc(var(--action-width) + 12px);
  }

  button[data-icon] {
    width: var(--action-width);
    font-size: var(--orbit-font-sm);
  }

  @media (max-width: ${() => BREAKPOINTS.DESKTOP}) {
    --action-width: var(--orbit-target);

    button span {
      display: none;
    }
  }

  @media (max-width: ${() => BREAKPOINTS.TABLET}) {
    --summary-size: 36px;
    --summary-gap: 8px;
    padding: 6px;

    li {
      gap: 4px;
    }

    a {
      grid-template-columns: 28px minmax(0, 1fr);
      padding: 10px 4px;
      gap: 4px 6px;
    }

    .rank {
      height: 28px;
    }

    li[data-me] .metric {
      margin-inline-end: 0;
    }

    .metric {
      grid-column: 2;
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 5px;
      margin-inline-start: calc(var(--summary-size) + var(--summary-gap));
      font-size: var(--orbit-font-sm);
      text-align: start;
      white-space: normal;
    }
  }
`
