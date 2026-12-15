import styled from 'vue3-styled-components'

export const SC_MediaHead = styled.header`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  font-size: var(--orbit-font-sm);

  h2 {
    margin: 0 auto 0 0;
    font-size: 1.18rem;
  }

  a {
    color: var(--ui-primary);
    display: inline-flex;
    align-items: center;
    min-height: var(--orbit-target);
    text-decoration: none;
    font-weight: 600;
  }
`

export const SC_MediaTools = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  overflow-wrap: anywhere;

  .choices[role='group'] {
    margin: 0;
    gap: 6px;
  }

  select {
    max-width: 100%;
    min-height: var(--orbit-target);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-full);
    background: var(--ui-bg-panel);
    color: var(--orbit-ink);
    padding: 5px 12px;
    cursor: pointer;
  }
`
