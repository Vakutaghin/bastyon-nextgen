import styled from 'vue3-styled-components'

export const SC_Toggle = styled.button`
  display: block;
  min-height: 44px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--ui-radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;

  &:hover {
    background: var(--color-bg-hover);
  }
`
