import styled from 'vue3-styled-components'
export const SC_Article = styled.div`
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  color: var(--orbit-ink);
  line-height: 1.68;
  font-size: clamp(1rem, 1.25vw, 1.125rem);
  gap: 1em;

  > * {
    margin: 0;
    min-width: 0;
  }

  :is(h1, h2, h3, h4, h5, h6) {
    color: var(--ui-text);
    letter-spacing: -0.032em;
    line-height: 1.22;
    margin-top: 0.5em;
  }

  :is(h1, h2, h3):first-child {
    margin-top: 0;
  }

  a[href] {
    color: var(--ui-primary);
    text-decoration: underline;
    text-underline-offset: 0.18em;
    user-select: text;
    -webkit-user-drag: none;
  }

  li::marker {
    color: var(--ui-primary);
    font-weight: 650;
  }

  blockquote,
  pre {
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
    padding: 1em;
  }

  blockquote {
    border-inline-start: 4px solid var(--ui-primary);
  }

  .ce-quote--center {
    text-align: center;
  }

  .ce-image__caption,
  blockquote footer {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
    margin-top: 0.45em;
  }

  .ce-image__caption {
    text-align: center;
  }

  button {
    display: block;
    width: 100%;
    border: 0;
    padding: 0;
    border-radius: var(--ui-radius-md);
    background: var(--ui-bg-control);
    cursor: zoom-in;
  }

  img {
    display: block;
    width: 100%;
    max-height: 80vh;
    object-fit: contain;
    border-radius: inherit;
  }

  .ce-image--with-border img {
    border: 1px solid var(--ui-border);
  }

  hr {
    width: 36%;
    border: 0;
    border-top: 3px dotted var(--orbit-switch);
    margin: 1em auto;
  }

  pre,
  .table-scroll {
    overflow: auto;
    font-size: 0.92em;
  }

  table {
    border-collapse: collapse;
    width: 100%;
  }

  td,
  th {
    padding: 0.5em 0.8em;
    border: 1px solid var(--ui-border);
    text-align: start;
    min-width: 6em;
  }

  th {
    background: var(--ui-bg-control);
    color: var(--ui-text);
  }
`
