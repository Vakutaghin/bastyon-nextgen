import styled from 'vue3-styled-components'
export const SC_Article = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;

  .row[role='toolbar'] {
    gap: 2px;
    background: var(--ui-bg-control);
    padding: 4px;
    border-radius: var(--ui-radius-md);
  }

  .tiptap {
    min-height: 14rem;
    font-size: 1.1rem;
    line-height: 1.6;
    padding: 6px;
    outline: none;
  }

  .tiptap p {
    margin-block: 0.5em;
  }

  .tiptap a {
    color: var(--ui-primary);
  }

  .tiptap blockquote {
    margin: 0;
    padding-inline-start: 12px;
    border-inline-start: 3px solid var(--ui-primary);
  }

  .tiptap pre {
    padding: 12px;
    overflow: auto;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  .tiptap [data-selected='true'] {
    outline: 2px solid var(--ui-primary);
  }

  .tiptap .is-empty:first-child::before {
    float: left;
    height: 0;
    pointer-events: none;
    color: var(--ui-text-muted);
    content: attr(data-placeholder);
  }
`
