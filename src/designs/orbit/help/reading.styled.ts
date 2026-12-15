import styled from 'vue3-styled-components'

export const SC_Reading = styled.article`
  min-width: 0;
  line-height: 1.65;
  overflow-wrap: anywhere;
  background: var(--ui-bg-panel);
  padding: var(--orbit-space);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);

  &[data-compact='true'] {
    padding: 0;
    box-shadow: none;
    font-size: var(--orbit-font-sm);
  }

  h2,
  h3,
  h4 {
    scroll-margin-top: calc(var(--top, 0px) + 12px);
    margin: 1.6em 0 0.5em;
    letter-spacing: -0.02em;
    line-height: 1.22;
  }

  h2 {
    font-size: 1.2em;
  }

  .headline {
    margin: 0 0 0.6em;
    font-size: 1.55em;
  }

  a,
  .term {
    color: var(--ui-primary);
    text-underline-offset: 3px;
  }

  .term {
    background: none;
    padding: 0;
    border: 0;
    cursor: pointer;
    font: inherit;
    text-decoration: underline dotted;
  }

  nav,
  small,
  [role='note'] > strong {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  nav,
  small {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
    margin-bottom: 10px;
  }

  ul,
  ol {
    padding-inline-start: 1.35em;
  }

  li {
    margin-block: 5px;
  }

  summary {
    cursor: pointer;
    font-weight: 600;
  }

  mark {
    color: var(--ui-primary);
    background: var(--orbit-soft);
    border-radius: var(--ui-radius-xs);
  }

  img {
    max-width: 100%;
    height: auto;
    border-radius: var(--ui-radius-md);
  }

  blockquote,
  pre,
  [role='note'],
  details {
    margin: 1em 0;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
    padding: 12px 16px;
  }

  [role='note'],
  blockquote {
    border-inline-start: 3px solid var(--ui-primary);
  }

  [data-kind='important'],
  [data-kind='tip'] {
    border-color: var(--ui-success);
  }

  [data-kind='warning'],
  [data-kind='caution'] {
    border-color: var(--orbit-error);
  }

  [role='note'] > :last-child {
    margin-bottom: 0;
  }

  pre,
  .table {
    max-width: 100%;
    overflow: auto;
  }

  code {
    font-size: 0.91em;
  }

  table {
    border-collapse: collapse;
    text-align: start;
  }

  td,
  th {
    border: 1px solid var(--ui-border);
    padding: 8px;
  }

  th {
    background: var(--ui-bg-control);
    text-align: start;
  }

  .align-center {
    text-align: center;
  }

  .align-right {
    text-align: right;
  }

  hr {
    border: 0;
    border-top: 1px solid var(--ui-border);
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    margin-top: var(--orbit-space);
    gap: 8px;
  }

  footer a {
    flex: 1 1 12rem;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    padding: 12px;
    text-decoration: none;
  }
`

export const SC_Definition = styled.div`
  width: min(21rem, var(--ui-floating-available-width, 90vw));
  max-height: var(--ui-floating-available-height, 75dvh);
  overflow: auto;
  background: var(--ui-bg-panel);
  border: 1px solid var(--ui-border);
  padding: 16px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  font-size: var(--orbit-font-sm);
  border-radius: var(--ui-radius-md);
  box-shadow: var(--orbit-floating-shadow);

  a {
    color: var(--ui-primary);
  }
`
