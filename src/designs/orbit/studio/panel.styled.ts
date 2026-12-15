import styled from 'vue3-styled-components'
import { BREAKPOINTS } from '@/styles/design-tokens'
export const SC_Panel = styled.div`
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;

  .columns,
  form,
  aside,
  section,
  dl,
  ol {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    align-content: start;
    min-width: 0;
  }

  .columns {
    gap: 20px;
  }

  @media (min-width: ${() => BREAKPOINTS.TABLET}) {
    .columns {
      grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
    }
  }

  aside,
  section {
    padding: 14px;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
  }

  aside section {
    padding: 0;
    border-top: 1px solid var(--ui-border);
    padding-top: 12px;
  }

  aside section button {
    width: 100%;
    background: var(--ui-bg-panel);
  }

  ul,
  ol,
  dl,
  dd,
  h3 {
    margin: 0;
  }

  h3 {
    font-size: 1rem;
  }

  dl,
  ol,
  ul,
  small,
  footer,
  em {
    font-size: var(--orbit-font-sm);
    line-height: 1.4;
  }

  dl div,
  ol li,
  footer,
  .segments {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }

  dl div {
    align-items: baseline;
  }

  dd {
    text-align: right;
    font-weight: 600;
  }

  small,
  dt,
  .metrics span {
    color: var(--ui-text-muted);
  }

  textarea {
    display: block;
    margin-top: 7px;
    padding: 10px;
    width: 100%;
    resize: vertical;
    background: var(--ui-bg-control);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
  }

  progress {
    width: 100%;
    accent-color: var(--ui-primary);
    height: 10px;
  }

  a,
  em,
  .current {
    color: var(--ui-primary);
  }

  ol,
  .countries,
  aside ul {
    list-style: none;
    padding: 0;
  }

  ol li {
    gap: 10px;
  }

  ol b {
    min-width: 4rem;
  }

  ol span {
    flex: 1;
  }

  em {
    font-style: normal;
    font-weight: 650;
  }

  ul {
    padding-left: 18px;
  }

  aside li button {
    padding: 10px;
    text-align: start;
    cursor: pointer;
    border: none;
    border-radius: var(--ui-radius-md);
    overflow-wrap: anywhere;
  }

  aside li small {
    display: block;
  }

  .remove[data-variant],
  [role='alert'] {
    color: var(--orbit-error);
  }

  .segments {
    justify-content: flex-start;
    gap: 4px;
  }

  .segments button {
    padding: 8px 12px;
    font-size: var(--orbit-font-sm);
  }

  .metrics {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
    gap: 8px;
  }

  .metrics > * {
    display: grid;
    gap: 6px;
    padding: 12px;
    border-radius: var(--ui-radius-md);
    border: 1px solid var(--ui-border);
    background: var(--ui-bg-panel);
    text-align: left;
    align-content: space-between;
    font-size: var(--orbit-font-sm);
  }

  .metrics strong {
    font-size: 1.14rem;
    font-variant-numeric: tabular-nums;
  }

  .metrics button {
    cursor: pointer;
  }

  .metrics button:hover,
  .selected {
    border-color: var(--ui-primary);
    color: var(--ui-primary);
    background: var(--ui-bg-control);
  }

  .metrics ~ section {
    margin-top: 12px;
    background: var(--ui-bg-panel);
    padding: 8px 0;
  }

  .refreshing {
    opacity: 0.66;
  }

  .countries li {
    display: grid;
    grid-template-columns: 32% 1fr auto;
    align-items: center;
    gap: 12px;
    margin-block: 8px;
  }
`
