import styled from 'vue3-styled-components'

export const SC_Tools = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  overflow-wrap: anywhere;
  color: var(--ui-text);
  font-size: 0.9375rem;

  details {
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: 12px;
  }

  summary {
    cursor: pointer;
    font-weight: 600;
  }

  details[open] > summary {
    margin-bottom: 12px;
  }

  form,
  .stack {
    display: grid;
    gap: 10px;
    grid-template-columns: minmax(0, 1fr);
  }

  .row,
  .path {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .path {
    border-left: 3px solid var(--ui-primary);
    padding-left: 10px;
  }

  label {
    display: grid;
    gap: 6px;
    min-width: 0;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(185px, 100%), 1fr));
    gap: 12px;
  }

  .tile {
    background: var(--ui-bg-control);
    padding: 10px;
    border-radius: var(--ui-radius-md);
  }

  small {
    color: var(--ui-text-muted);
    display: block;
  }

  input:not([type='checkbox']),
  select,
  button {
    font: inherit;
    min-width: 0;
    max-width: 100%;
    padding: 9px 12px;
    min-height: 40px;
    border: 1px solid var(--ui-border);
    background: var(--ui-bg-control);
    color: inherit;
    border-radius: var(--ui-radius-md);
  }

  input[type='checkbox'] {
    accent-color: var(--ui-primary);
    width: 18px;
    height: 18px;
  }

  button {
    cursor: pointer;
    font-weight: 600;
  }

  button:not(:disabled):hover,
  button.primary {
    color: var(--ui-primary);
    border-color: var(--ui-primary);
  }

  button:disabled {
    cursor: default;
    opacity: 0.55;
  }

  [role='alert'],
  .warn {
    color: var(--ui-error);
  }

  img {
    max-width: 100%;
    width: 320px;
    justify-self: center;
  }

  ul {
    margin: 0;
    padding-left: 18px;
  }

  .scroll {
    max-height: 320px;
    overflow: auto;
  }
`

export const SC_Neighbors = styled.div`
  width: 100%;
  max-width: 440px;
  justify-self: center;

  svg {
    display: block;
    width: 100%;
  }

  text {
    fill: var(--ui-text);
    font: 12px monospace;
    text-anchor: middle;
  }

  path,
  circle {
    fill: var(--ui-primary);
  }

  line {
    stroke: var(--ui-primary);
    stroke-width: 1.6;
  }

  .center {
    fill: var(--ui-bg-panel);
    stroke: var(--ui-primary);
    stroke-width: 3;
  }
`
