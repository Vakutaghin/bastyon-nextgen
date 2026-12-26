import styled from 'vue3-styled-components'

export const SC_Format = styled.label`
  display: inline-flex;
  align-items: center;

  select {
    font: inherit;
    color: inherit;
    background: var(--ui-bg-control);
    border: 0;
    border-radius: var(--ui-radius-md);
    padding: 4px;
    max-width: 9em;
    cursor: pointer;
  }

  select:disabled {
    opacity: 0.6;
    cursor: default;
  }
`
