import styled from 'vue3-styled-components'

export const SC_Auth = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  overflow-wrap: anywhere;

  p,
  h3 {
    margin: 0;
  }

  small,
  .hint {
    color: var(--ui-text-muted);
    font-size: var(--orbit-font-sm);
  }

  .hint,
  code {
    padding: 12px;
    background: var(--ui-bg-control);
    border-radius: var(--ui-radius-md);
  }

  code {
    display: block;
    margin-top: 8px;
    user-select: text;
  }

  [role='alert'] {
    color: var(--orbit-error);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .row > strong {
    margin-right: auto;
  }

  .account {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 4px;
    align-items: center;
  }

  .account > button:first-child {
    background: transparent;
    border: 0;
    text-align: left;
    padding: 6px;
    border-radius: var(--ui-radius-md);
    cursor: pointer;
  }

  .account > button:first-child:hover,
  .account > button[aria-current] {
    background: var(--ui-bg-control);
  }

  .challenge {
    justify-self: center;
    background: var(--orbit-white);
    max-width: 100%;
    padding: 6px;
    border-radius: var(--ui-radius-md);
  }
`
