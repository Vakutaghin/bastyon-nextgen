import styled from 'vue3-styled-components'
export const SC_Editor = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  font-size: var(--orbit-font-sm);

  strong:not(:first-child) {
    margin-top: 4px;
  }

  small {
    color: var(--ui-text-muted);
    font-size: inherit;
  }

  .over,
  [role='alert'] {
    color: var(--orbit-error);
  }

  a {
    color: var(--ui-primary);
  }

  .choices,
  .art,
  li {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .choices,
  .art {
    flex-wrap: wrap;
  }

  .choices button,
  .handle,
  .picker button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
    border: 0;
    background: var(--ui-bg-control);
    min-height: var(--orbit-target);
    color: var(--orbit-ink);
    border-radius: var(--ui-radius-md);
    font-weight: 600;
    padding: 8px;
  }

  .choices button {
    flex: 1 1 auto;
  }

  .choices [aria-checked='true'],
  .choices [aria-pressed='true'] {
    background: var(--orbit-cta);
    color: var(--orbit-white);
  }

  .handle {
    touch-action: none;
    cursor: grab;
    min-width: var(--orbit-target);
  }

  ol,
  .picker {
    list-style: none;
    margin: 0;
    max-height: 16rem;
    padding: 0;
    overflow: auto;
    overscroll-behavior: contain;
  }

  li + li,
  .picker button + button {
    margin-top: 4px;
  }

  li span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .picker button {
    width: 100%;
    justify-content: flex-start;
    text-align: start;
    background: transparent;
    overflow-wrap: anywhere;
  }

  .picker button:disabled {
    opacity: 0.6;
  }

  .picker button:hover,
  .dragging {
    background: var(--ui-bg-control);
  }

  .picker [aria-pressed='true'] {
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  svg {
    flex: none;
  }

  textarea {
    margin-top: 6px;
    display: block;
    resize: vertical;
    width: 100%;
    background: var(--ui-bg-control);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: 12px;
    color: inherit;
  }

  .art img {
    width: 64px;
    height: 56px;
    object-fit: cover;
    border-radius: var(--ui-radius-md);
  }
`
