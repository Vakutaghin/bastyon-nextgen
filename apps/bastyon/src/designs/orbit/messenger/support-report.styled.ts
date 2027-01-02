import styled from 'vue3-styled-components'

export const SC_Report = styled.div`
  font-size: var(--orbit-font-sm);
  overflow-wrap: anywhere;

  strong {
    display: block;
    margin-top: 1rem;
  }

  ul {
    padding-inline-start: 1.25rem;
  }

  pre {
    padding: 12px;
    max-height: 32vh;
    background: var(--ui-bg);
    border-radius: var(--ui-radius-md);
    white-space: pre-wrap;
    overflow: auto;
    user-select: text;
  }
`
