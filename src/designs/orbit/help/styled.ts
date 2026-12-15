import styled from 'vue3-styled-components'

export const SC_Tools = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  justify-content: flex-end;
  min-width: 0;

  button[aria-pressed='true'] {
    color: var(--ui-primary);
  }
`

export const SC_Workspace = styled.div`
  display: grid;
  gap: var(--gap);
  align-items: start;
  grid-template-columns: minmax(0, 1fr);

  &[data-split='true'] {
    grid-template-columns: clamp(250px, 30%, 330px) minmax(0, 1fr);
  }

  &[data-split='true'] > aside {
    position: sticky;
    top: calc(var(--top) + var(--gap));
    max-height: calc(100dvh - var(--top) - 2 * var(--gap) - var(--orbit-player-space, 0px));
    grid-template-rows: auto minmax(0, 1fr);
  }
`

export const SC_Navigator = styled.aside`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 10px;
  font-size: var(--orbit-font-sm);
  background: var(--ui-bg-panel);
  border-radius: var(--ui-radius-lg);
  box-shadow: var(--orbit-shadow);

  [role='tablist'] {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 3px;
  }

  [role='tabpanel'] {
    overflow: auto;
    scrollbar-width: thin;
    padding: 4px;
  }

  ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  ul ul {
    padding-inline-start: 13px;
    border-inline-start: 1px solid var(--ui-border);
  }

  .row {
    display: flex;
    align-items: center;
    border-radius: var(--ui-radius-md);
  }

  .row > svg {
    flex: none;
    margin-inline: 10px;
    color: var(--ui-text-muted);
  }

  .draft {
    color: var(--ui-text-muted);
  }

  a,
  button {
    display: flex;
    gap: 6px;
    min-height: 40px;
    border: 0;
    background: transparent;
    color: inherit;
    border-radius: var(--ui-radius-md);
    cursor: pointer;
    padding: 8px;
    text-align: start;
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  a {
    flex: 1;
    flex-direction: column;
    justify-content: center;
  }

  button {
    align-items: center;
    justify-content: center;
  }

  [role='tabpanel'] > button {
    justify-content: space-between;
    width: 100%;
  }

  button svg {
    flex: none;
  }

  small,
  p {
    color: var(--ui-text-muted);
  }

  a:hover,
  button:hover,
  .active {
    color: var(--ui-primary);
    background: var(--ui-bg-control);
  }

  [role='tab'] {
    font-size: 0.8rem;
    font-weight: 600;
    padding-inline: 4px;
  }

  [aria-selected='true'] {
    color: var(--orbit-white);
    background: var(--orbit-cta);
  }

  mark {
    background: var(--orbit-soft);
    color: var(--ui-primary);
  }
`

export const SC_Books = styled.div`
  margin-top: var(--gap);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
  gap: var(--gap);

  section {
    background: var(--ui-bg-panel);
    border-radius: var(--ui-radius-lg);
    padding: var(--orbit-space);
    box-shadow: var(--orbit-shadow);
  }

  a {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-block: 6px;
    color: var(--ui-text-muted);
    text-decoration: none;
  }

  svg {
    flex: none;
  }

  a:first-child {
    color: var(--ui-primary);
    font-weight: 650;
  }

  a:hover {
    text-decoration: underline;
  }
`
