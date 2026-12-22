import styled from 'vue3-styled-components'

export const SC_Row = styled.button`
  display: flex;
  width: 100%;
  min-width: 0;
  gap: 12px;
  align-items: center;
  padding: 10px;
  min-height: var(--orbit-target);
  background: none;
  border: 0;
  border-radius: var(--ui-radius-md);
  text-align: start;
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: var(--ui-bg-control);
  }
`
export const SC_Form = styled.form`
  .field {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--ui-bg-panel);
    padding: 3px 0 10px;
  }

  .field > div > div {
    padding: 4px 5px 4px 12px;
    gap: 6px;
  }

  input[type='search']::-webkit-search-cancel-button {
    display: none;
  }

  header,
  .recent {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
  }

  header {
    color: var(--ui-text-muted);
    font-weight: 600;
    font-size: var(--orbit-font-sm);
    padding-inline-start: 8px;
    margin-top: 8px;
    min-height: var(--orbit-target);
  }

  section + section {
    border-top: 1px solid var(--ui-border);
    margin-top: 6px;
  }

  p {
    color: var(--ui-text-muted);
    text-align: center;
    padding: 12px 0;
  }

  button[data-result] {
    scroll-margin-top: 72px;
  }
`
export const SC_Box = styled.section`
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  padding: 8px;
  border: 1px solid var(--ui-border);

  nav {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    margin-top: 6px;
  }

  nav button {
    flex: auto;
    border: 0;
    background: none;
    cursor: pointer;
    min-height: var(--orbit-target);
    font-size: var(--orbit-font-sm);
    color: var(--ui-text-muted);
    border-radius: var(--ui-radius-md);
    padding: 6px 10px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  nav button:hover {
    background: var(--ui-bg-control);
  }

  nav button[aria-pressed='true'] {
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }

  .edit {
    display: flex;
    gap: 10px;
    align-items: center;
    border: 0;
    width: 100%;
    padding: 10px 12px;
    min-height: var(--orbit-target);
    border-radius: var(--ui-radius-md);
    cursor: pointer;
    background: var(--ui-bg-control);
    text-align: start;
  }

  .edit svg {
    flex: none;
    color: var(--ui-primary);
  }

  .edit span {
    overflow-wrap: anywhere;
    flex: auto;
  }
`
