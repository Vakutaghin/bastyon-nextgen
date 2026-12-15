import styled from 'vue3-styled-components'

export const SC_Transfer = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;

  textarea {
    display: block;
    box-sizing: border-box;
    margin-block: 7px;
    padding: 12px 14px;
    width: 100%;
    resize: vertical;
    background: var(--ui-bg-control);
    color: var(--ui-text);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    font: inherit;
  }

  textarea:focus {
    outline: 2px solid var(--ui-primary);
  }

  .results {
    display: grid;
    gap: 4px;
    max-height: 14rem;
    overflow: auto;
  }

  .results button {
    cursor: pointer;
    border: 0;
    text-align: left;
    background: var(--ui-bg-control);
    color: var(--orbit-ink);
    border-radius: var(--ui-radius-md);
    min-height: var(--orbit-target);
    padding: 10px 14px;
    overflow-wrap: anywhere;
  }

  .results button:hover {
    background: var(--orbit-soft);
  }

  .receipt {
    display: grid;
    gap: 8px;
    padding: 14px;
    border-radius: var(--ui-radius-md);
    background: var(--orbit-soft);
  }
`
