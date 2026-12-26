import styled from 'vue3-styled-components'

export const SC_Nomad = styled.div`
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  font-size: 14px;
  color: var(--ui-text);
  overflow-wrap: anywhere;

  .stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }

  .row,
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .tabs {
    display: flex;
    gap: 4px;
    overflow: auto;
    border-bottom: 1px solid var(--ui-border);
    padding-bottom: 8px;
  }

  .tabs button {
    white-space: nowrap;
    background: none;
    color: var(--ui-text-muted);
  }

  .tabs button[aria-pressed='true'] {
    color: var(--ui-primary);
    background: var(--ui-bg-elevated);
    font-weight: 600;
  }

  .grow {
    flex: 1 1 170px;
    min-width: 0;
  }

  .panel {
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: 12px;
  }

  .list {
    list-style: none;
    padding: 0;
    margin: 0;
    max-height: 42vh;
    overflow: auto;
  }

  .list li {
    padding: 10px 0;
    border-bottom: 1px solid var(--ui-border);
  }

  .list li:last-child {
    border: none;
  }

  .muted,
  small {
    display: block;
    color: var(--ui-text-muted);
    line-height: 1.45;
  }

  .error {
    color: var(--ui-error);
  }

  .actions > button,
  .tabs button,
  .row > button {
    border: 0;
    cursor: pointer;
    min-height: 34px;
    padding: 7px 12px;
    border-radius: var(--ui-radius-md);
    font: inherit;
    color: var(--ui-text-highlighted);
    background: var(--ui-bg-elevated);
  }

  .actions button.primary,
  .row button.primary {
    background: var(--ui-primary);
    color: var(--ui-bg);
  }

  button:disabled {
    opacity: 0.55;
    cursor: default;
  }

  button:enabled:hover {
    filter: brightness(0.93);
  }

  .control {
    box-sizing: border-box;
    background: var(--ui-bg);
    border: 1px solid var(--ui-border);
    color: var(--ui-text-highlighted);
    border-radius: var(--ui-radius-md);
    min-height: 38px;
    padding: 8px 10px;
    max-width: 100%;
    font: inherit;
    min-width: 0;
  }

  textarea.control {
    width: 100%;
    font-family: monospace;
    resize: vertical;
    line-height: 1.5;
  }

  label {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  input[type='checkbox'] {
    accent-color: var(--ui-primary);
  }

  summary {
    cursor: pointer;
    color: var(--ui-primary);
  }

  p {
    margin: 0;
  }
`
