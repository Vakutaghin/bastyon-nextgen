import styled from 'vue3-styled-components'
export const SC_Results = styled.div`
  margin-top: 14px;

  header,
  li > div {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  button[data-result] {
    text-align: start;
    border: 0;
    background: none;
    min-height: var(--orbit-target);
    flex: auto;
    cursor: pointer;
    padding: 8px;
    overflow-wrap: anywhere;
    border-radius: var(--ui-radius-md);
  }

  button[data-result]:hover {
    background: var(--ui-bg-control);
  }

  small {
    display: block;
    color: var(--ui-text-muted);
  }
`
