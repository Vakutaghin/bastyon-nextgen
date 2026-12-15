import styled from 'vue3-styled-components'
export const SC_Tools = styled.div`
  display: flex;
  gap: 5px;
  padding: 6px 12px;
  background: var(--ui-bg-panel);
  color: var(--ui-text);
  overflow-wrap: anywhere;
  flex-wrap: wrap;
  align-items: center;
  font-size: var(--orbit-font-sm);

  &.stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    padding: 0;
  }

  &.stack button {
    justify-content: flex-start;
  }

  .wide {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
  }

  .grow {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .summary {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--ui-text-muted);
  }

  .reactions {
    display: flex;
    align-items: center;
    overflow-wrap: anywhere;
    flex-wrap: wrap;
    justify-content: space-evenly;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  .reactions button {
    background: transparent;
    border: 0;
    cursor: pointer;
    font-size: 1.35rem;
    padding: 7px;
  }

  .reactions button:disabled {
    opacity: 0.45;
  }

  .reactions button:hover {
    background: var(--orbit-soft);
    border-radius: var(--ui-radius-full);
  }

  input,
  select,
  textarea {
    font: inherit;
    font-size: 1rem;
    color: var(--ui-text);
    background: var(--ui-bg-control);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: 9px 10px;
    min-width: 0;
    width: 100%;
  }

  input:focus,
  select:focus,
  textarea:focus {
    outline: 2px solid var(--ui-primary);
  }

  .calendar {
    display: grid;
    place-items: center;
    position: relative;
    width: 38px;
    height: 38px;
    overflow: hidden;
  }

  .calendar:focus-within {
    outline: 2px solid var(--ui-primary);
    border-radius: 50%;
  }

  .calendar input {
    position: absolute;
    inset: 0;
    opacity: 0;
    height: 100%;
    padding: 0;
    cursor: pointer;
  }

  .calendar input::-webkit-calendar-picker-indicator {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    cursor: pointer;
  }
`
